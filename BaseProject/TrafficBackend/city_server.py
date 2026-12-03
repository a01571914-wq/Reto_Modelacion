# TC2008B. Sistemas Multiagentes y Gráficas Computacionales
# Python flask server to interact with webGL.
# Octavio Navarro. 2024

import os
import json
import requests
from flask import Flask, request, jsonify
from flask_cors import CORS, cross_origin
from traffic_base.agent import *
from traffic_base.model import CityModel

# Size of the board:
number_agents = 10
# Aparicion de coches: cada cuantos steps y cuantos (1 por esquina = 4)
spawn_every = 10
cars_per_spawn = 4
width = 28
height = 28
cityModel = None
currentStep = 0

# API del concurso: validacion de intentos.
# Dentro de Docker, 'localhost' es el propio contenedor. Si el API corre en tu
# compu, define CONTEST_API_URL=http://host.docker.internal:5000/api/
CONTEST_URL = os.environ.get("CONTEST_API_URL", "http://localhost:5000/api/")
CONTEST_ENDPOINT = "validate_attempt"
CONTEST_YEAR = 2024
CONTEST_CLASSROOM = 301
CONTEST_TEAM = "Equipo 1"

# This application will be used to interact with WebGL
app = Flask("Traffic example")
cors = CORS(app, origins=["http://localhost"])


# This route will be used to send the parameters of the simulation to the server.
# The servers expects a POST request with the parameters in a.json.
@app.route("/init", methods=["GET", "POST"])
@cross_origin()
def initModel():
    global currentStep, cityModel, number_agents, width, height
    global spawn_every, cars_per_spawn

    if request.method == "POST":
        try:
            number_agents = int(request.json.get("NAgents"))
            width = int(request.json.get("width"))
            height = int(request.json.get("height"))
            spawn_every = int(request.json.get("spawnEvery", spawn_every))
            cars_per_spawn = int(request.json.get("carsPerSpawn", cars_per_spawn))
            currentStep = 0

        except Exception as e:
            print(e)
            return jsonify({"message": "Error initializing the model"}), 500

    print(f"Model parameters:{number_agents, width, height}")

    # Create the model using the parameters sent by the application
    cityModel = CityModel(number_agents, spawn_every=spawn_every,
                          cars_per_spawn=cars_per_spawn)

    # Return a message to saying that the model was created successfully
    return jsonify(
        {"message": f"Parameters recieved, model initiated.\nSize: {width}x{height}"}
    )


# Cambia la aparicion de coches sin reiniciar la simulacion (sliders de la GUI)
@app.route("/config", methods=["POST"])
@cross_origin()
def config():
    global spawn_every, cars_per_spawn
    try:
        spawn_every = max(1, int(request.json.get("spawnEvery", spawn_every)))
        cars_per_spawn = min(4, max(1, int(request.json.get("carsPerSpawn", cars_per_spawn))))
        if cityModel is not None:
            cityModel.spawn_every = spawn_every
            cityModel.cars_per_spawn = cars_per_spawn
        return jsonify({"spawnEvery": spawn_every, "carsPerSpawn": cars_per_spawn})
    except Exception as e:
        print(e)
        return jsonify({"message": "Error with config"}), 500


# This route will be used to get the positions of the agents
@app.route("/getAgents", methods=["GET"])
@cross_origin()
def getAgents():
    global cityModel

    if request.method == "GET":
        # Get the positions of the agents and return them to WebGL in JSON.json.t.
        # Note that the positions are sent as a list of dictionaries, where each dictionary has the id and position of an agent.
        # The y coordinate is set to 1, since the agents are in a 3D world. The z coordinate corresponds to the row (y coordinate) of the grid in mesa.
        try:
            agentCells = cityModel.grid.all_cells.select(
                lambda cell: any(isinstance(obj, Car) for obj in cell.agents)
            ).cells
            # print(f"CELLS: {agentCells}")

            agents = [
                (cell.coordinate, agent)
                for cell in agentCells
                for agent in cell.agents
                if isinstance(agent, Car)
            ]
            # print(f"AGENTS: {agents}")

            agentPositions = [
                {"id": str(a.unique_id), "x": coordinate[0], "y": 1, "z": coordinate[1],
                 "direction": cityModel.road_direction(coordinate)}
                for (coordinate, a) in agents
            ]
            # print(f"AGENT POSITIONS: {agentPositions}")

            return jsonify({"positions": agentPositions})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with the agent positions"}), 500


# This route will be used to get the positions of the obstacles
@app.route("/getObstacles", methods=["GET"])
@cross_origin()
def getObstacles():
    global cityModel

    if request.method == "GET":
        try:
            # Get the positions of the obstacles and return them to WebGL in JSON.json.t.
            # Same as before, the positions are sent as a list of dictionaries, where each dictionary has the id and position of an obstacle.

            obstacleCells = cityModel.grid.all_cells.select(
                lambda cell: any(isinstance(obj, Obstacle) for obj in cell.agents)
            )
            # print(f"CELLS: {agentCells}")

            agents = [
                (cell.coordinate, agent)
                for cell in obstacleCells
                for agent in cell.agents
                if isinstance(agent, Obstacle)
            ]
            # print(f"AGENTS: {agents}")

            obstaclePositions = [
                {"id": str(a.unique_id), "x": coordinate[0], "y": 1, "z": coordinate[1]}
                for (coordinate, a) in agents
            ]
            # print(f"OBSTACLE POSITIONS: {obstaclePositions}")

            return jsonify({"positions": obstaclePositions})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with obstacle positions"}), 500


# Función de ayuda: posiciones de todos los agentes de un tipo
def positionsOf(agentType):
    return [
        {"id": str(a.unique_id), "x": a.cell.coordinate[0], "y": 1, "z": a.cell.coordinate[1]}
        for a in cityModel.agents_by_type.get(agentType, [])
    ]


@app.route("/getTrafficLights", methods=["GET"])
@cross_origin()
def getTrafficLights():
    try:
        lights = positionsOf(Traffic_Light)
        for data, light in zip(lights, cityModel.agents_by_type.get(Traffic_Light, [])):
            data["state"] = light.state
        return jsonify({"positions": lights})
    except Exception as e:
        print(e)
        return jsonify({"message": "Error with traffic lights"}), 500


@app.route("/getRoads", methods=["GET"])
@cross_origin()
def getRoads():
    try:
        roads = positionsOf(Road)
        for data, road in zip(roads, cityModel.agents_by_type.get(Road, [])):
            data["direction"] = road.direction
        return jsonify({"positions": roads})
    except Exception as e:
        print(e)
        return jsonify({"message": "Error with roads"}), 500


@app.route("/getDestinations", methods=["GET"])
@cross_origin()
def getDestinations():
    try:
        return jsonify({"positions": positionsOf(Destination)})
    except Exception as e:
        print(e)
        return jsonify({"message": "Error with destinations"}), 500


def send_attempt():
    """Manda al API del concurso los resultados de la simulacion actual."""
    data = {
        "year": CONTEST_YEAR,
        "classroom": CONTEST_CLASSROOM,
        "name": CONTEST_TEAM,
        "current_cars": len(cityModel.agents_by_type.get(Car, [])),
        "total_arrived": cityModel.arrived,
        "total_spawned": cityModel.spawned,
    }
    headers = {"Content-Type": "application/json"}

    # Si el API no esta disponible no debe tumbar la simulacion
    try:
        response = requests.post(CONTEST_URL + CONTEST_ENDPOINT,
                                 data=json.dumps(data), headers=headers, timeout=5)
    except requests.RequestException as e:
        print("Request failed:", e)
        return {"sent": data, "ok": False, "error": str(e)}

    print("Request " + ("successful" if response.status_code == 200 else "failed"),
          "Status code:", response.status_code)
    try:
        body = response.json()
    except ValueError:
        body = response.text
    print("Response:", body)
    return {"sent": data, "ok": response.status_code == 200,
            "status": response.status_code, "response": body}


# Para probar la conexion con el API del concurso desde el navegador:
# http://localhost:8585/sendAttempt
@app.route("/sendAttempt", methods=["GET"])
@cross_origin()
def sendAttempt():
    if cityModel is None:
        return jsonify({"message": "Primero inicia el modelo (/init)."}), 400
    return jsonify(send_attempt())


# This route will be used to update the model
@app.route("/update", methods=["GET"])
@cross_origin()
def updateModel():
    global currentStep, cityModel
    if request.method == "GET":
        try:
            # Update the model and return a message to WebGL saying that the model was updated successfully
            cityModel.step()
            currentStep += 1
            return jsonify(
                {
                    "message": f"Model updated to step {currentStep}.",
                    "currentStep": currentStep,
                    "running": cityModel.running,
                    "activeCars": len(cityModel.agents_by_type.get(Car, [])),
                    "arrived": cityModel.arrived,
                }
            )
        except Exception as e:
            print(e)
            return jsonify({"message": "Error during step."}), 500


if __name__ == "__main__":
    # Run the flask server in port 8585
    host = os.environ.get("FLASK_HOST", "localhost")
    port = int(os.environ.get("FLASK_PORT", "8585"))
    debug = os.environ.get("FLASK_DEBUG", "true").lower() in ("1", "true", "yes")
    app.run(host=host, port=port, debug=debug)