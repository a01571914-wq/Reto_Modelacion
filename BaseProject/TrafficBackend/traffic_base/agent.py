from mesa.discrete_space import CellAgent, FixedAgent

class Car(CellAgent):
    """
    Coche de una casilla que sigue su ruta de A* hasta su destino.
    """
    def __init__(self, model, cell, destination):
        super().__init__(model)
        self.cell = cell
        self.destination = destination
        self.path = model.find_path(cell.coordinate, destination.cell.coordinate)
        self.waiting = 0          # cuántos steps lleva parado
        self.in_traffic = False   # True si tiene coche enfrente Y atrás

    def has_car(self, pos):
        if pos is None:
            return False
        return any(isinstance(a, Car) for a in self.model.grid[pos].agents)

    def red_light(self, pos):
        for a in self.model.grid[pos].agents:
            if isinstance(a, Traffic_Light) and a.state is False:
                return True
        return False

    def front_cell(self):
        """Siguiente casilla de la ruta."""
        return self.path[1] if len(self.path) > 1 else None

    def back_cell(self):
        """Casilla de atrás, según la dirección de la calle donde está."""
        d = self.model.road_direction(self.cell.coordinate)
        if d is None:
            return None
        dx, dy = self.model.MOVES[d]
        x, y = self.cell.coordinate
        back = (x - dx, y - dy)
        if self.model.road_direction(back) is None:
            return None
        return back

    def step(self):
        front = self.front_cell()
        if front is None:          # sin ruta: intenta calcularla otra vez
            self.path = self.model.find_path(self.cell.coordinate,
                                             self.destination.cell.coordinate)
            return

        # Semáforo en rojo enfrente: esperar (no cuenta como tráfico)
        if self.red_light(front):
            return

        # Detección de tráfico: casilla de enfrente y de atrás
        if self.has_car(front):
            self.waiting += 1
            self.in_traffic = self.has_car(self.back_cell())
            # 3 steps atorado con coches enfrente y atrás: busco otra ruta
            if self.in_traffic and self.waiting >= 3:
                self.path = self.model.find_path(self.cell.coordinate,
                                                 self.destination.cell.coordinate,
                                                 avoid_traffic=True)
                self.waiting = 0
            return

        # Moverse
        self.waiting = 0
        self.in_traffic = False
        self.cell = self.model.grid[front]
        self.path.pop(0)

        # Llegué: me quito de la simulación
        if self.cell.coordinate == self.destination.cell.coordinate:
            self.model.arrived += 1
            self.remove()

class Traffic_Light(FixedAgent):
    """
    Traffic light. Where the traffic lights are in the grid.
    """
    def __init__(self, model, cell, state = False, timeToChange = 10):
        """
        Creates a new Traffic light.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
            state: Whether the traffic light is green or red
            timeToChange: After how many step should the traffic light change color 
        """
        super().__init__(model)
        self.cell = cell
        self.state = state
        self.timeToChange = timeToChange

    def step(self):
        """ 
        To change the state (green or red) of the traffic light in case you consider the time to change of each traffic light.
        """
        if self.model.steps % self.timeToChange == 0:
            self.state = not self.state

class Destination(FixedAgent):
    """
    Destination agent. Where each car should go.
    """
    def __init__(self, model, cell):
        """
        Creates a new destination agent
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell

class Obstacle(FixedAgent):
    """
    Obstacle agent. Just to add obstacles to the grid.
    """
    def __init__(self, model, cell):
        """
        Creates a new obstacle.
        
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell

class Road(FixedAgent):
    """
    Road agent. Determines where the cars can move, and in which direction.
    """
    def __init__(self, model, cell, direction= "Left"):
        """
        Creates a new road.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell
        self.direction = direction
