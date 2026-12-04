from mesa import Model
from mesa.discrete_space import OrthogonalMooreGrid
from .agent import *
from .astar import a_star
import json
import requests


class CityModel(Model):
    """
    Creates a model based on a city map.

    Args:
        N: Number of agents in the simulation
        seed: Random seed for the model
    """

    def __init__(self, N, seed=42, spawn_every=10, cars_per_spawn=4):

        super().__init__(seed=seed)

        # Aparicion de coches (se pueden cambiar desde la GUI con /config):
        #  spawn_every:    cada cuantos steps aparecen coches (1 = en cada step)
        #  cars_per_spawn: cuantos coches aparecen esa vez (1 a 4, uno por esquina)
        self.spawn_every = spawn_every
        self.cars_per_spawn = cars_per_spawn

        # Load the map dictionary. The dictionary maps the characters in the map file to the corresponding agent.
        dataDictionary = json.load(open("city_files/mapDictionary.json"))

        self.num_agents = N
        self.traffic_lights = []
        self.destinations = []

        # Load the map file. The map file is a text file where each character represents an agent.
        with open("city_files/2025_base.txt") as baseFile:
            lines = baseFile.readlines()
            self.width = len(lines[0].strip())
            self.height = len(lines)

            self.grid = OrthogonalMooreGrid(
                [self.width, self.height], capacity=100, torus=False
            )

            # Goes through each character in the map file and creates the corresponding agent.
            for r, row in enumerate(lines):
                for c, col in enumerate(row.strip()):

                    cell = self.grid[(c, self.height - r - 1)]

                    if col in ["v", "^", ">", "<"]:
                        agent = Road(self, cell, dataDictionary[col])

                    elif col in ["S", "s"]:
                        direction = self.light_direction(lines, r, c, dataDictionary)
                        Road(self, cell, direction)
                        agent = Traffic_Light(
                            self,
                            cell,
                            False if col == "S" else True,
                            int(dataDictionary[col]),
                        )
                        self.traffic_lights.append(agent)

                    elif col == "#":
                        agent = Obstacle(self, cell)

                    elif col == "D":
                        agent = Destination(self, cell)
                        self.destinations.append(agent)

        self.graph = self.build_graph()
        self.arrived = 0
        self.spawned = 0        # total de coches que han aparecido
        self.corners = [(0, 0), (self.width - 1, 0),
                        (0, self.height - 1), (self.width - 1, self.height - 1)]
        self.running = True

    # Cuánto cambia (x, y) cada dirección. y crece hacia arriba en el grid.
    MOVES = {"Up": (0, 1), "Down": (0, -1), "Left": (-1, 0), "Right": (1, 0)}
    OPPOSITE = {"Up": "Down", "Down": "Up", "Left": "Right", "Right": "Left"}

    def road_direction(self, pos):
        """Dirección de la calle en pos, o None si no es calle."""
        if not (0 <= pos[0] < self.width and 0 <= pos[1] < self.height):
            return None
        for a in self.grid[pos].agents:
            if isinstance(a, Road):
                return a.direction
        return None

    def is_destination(self, pos):
        if not (0 <= pos[0] < self.width and 0 <= pos[1] < self.height):
            return False
        return any(isinstance(a, Destination) for a in self.grid[pos].agents)

    def build_graph(self):
        """graph[celda] = [(celda_vecina, peso), ...] solo en el sentido de las calles."""
        graph = {}
        for cell in self.grid.all_cells:
            pos = cell.coordinate
            d = self.road_direction(pos)
            if d is None:
                continue
            dx, dy = self.MOVES[d]
            edges = []
            #Enfrente: cualquier calle que no vaya en sentido contrario
            front = (pos[0] + dx, pos[1] + dy)
            fd = self.road_direction(front)
            if fd is not None and fd != self.OPPOSITE[d]:
                edges.append((front, 1))
            for side in self.MOVES:
                if side in (d, self.OPPOSITE[d]):
                    continue
                sx, sy = self.MOVES[side]
                beside = (pos[0] + sx, pos[1] + sy)
                #Vuelta: la calle de al lado sale hacia ese lado
                if self.road_direction(beside) == side:
                    edges.append((beside, 1))
                #Cambio de carril: diagonal adelante, mismo sentido
                diag = (pos[0] + dx + sx, pos[1] + dy + sy)
                if self.road_direction(diag) == d:
                    edges.append((diag, 2))
            #Entrar a un destino que esté pegado (enfrente o a un lado)
            for mx, my in self.MOVES.values():
                nxt = (pos[0] + mx, pos[1] + my)
                if self.is_destination(nxt):
                    edges.append((nxt, 1))
            graph[pos] = edges
        return graph

    def find_path(self, start, goal, avoid_traffic=False):
        extra = None
        if avoid_traffic:
            # Celdas con coche cuestan 5 más: así busca otra ruta
            def extra(pos):
                return 5 if any(isinstance(a, Car) for a in self.grid[pos].agents) else 0
        return a_star(self.graph, start, goal, extra)

    def light_direction(self, lines, r, c, dataDictionary):
        left = lines[r][c - 1] if c > 0 else "#"
        right = lines[r][c + 1] if c + 1 < len(lines[r].strip()) else "#"
        for ch in (left, right):
            if ch in ["<", ">"]:
                return dataDictionary[ch]
        up = lines[r - 1][c] if r > 0 else "#"
        down = lines[r + 1][c] if r + 1 < len(lines) else "#"
        for ch in (up, down):
            if ch in ["^", "v"]:
                return dataDictionary[ch]
        return "Left"

    def spawn_cars(self):
        """Pone hasta cars_per_spawn coches, maximo uno por esquina libre."""
        free = [pos for pos in self.corners
                if not any(isinstance(a, Car) for a in self.grid[pos].agents)]
        # Las esquinas en orden al azar, para que no salgan siempre de la misma
        self.random.shuffle(free)
        for pos in free[:self.cars_per_spawn]:
            Car(self, self.grid[pos], self.random.choice(self.destinations))
            self.spawned += 1
        # Si las 4 esquinas estan ocupadas la ciudad se lleno: se detiene
        if len(free) == 0:
            self.running = False

    def step(self):
        """Advance the model by one step."""
        # Steps 1, 1 + spawn_every, 1 + 2 * spawn_every, ...
        if (self.steps - 1) % self.spawn_every == 0:
            self.spawn_cars()
        self.agents.shuffle_do("step")
        