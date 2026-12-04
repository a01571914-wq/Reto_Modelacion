# Reto_Modelacion

Integrantes:
Luis Felipe Loera A01571914
Carlos Enrique Rosete A01787471

Descripcion del reto:

Movilidad Urbana

La movilidad urbana, se define como la habilidad de transportarse de un lugar a otro y es fundamental para el desarrollo económico y social y la calidad de vida de los habitantes de una ciudad. Desde hace un tiempo, asociar la movilidad con el uso del automóvil ha sido un signo distintivo de progreso. Sin embargo, esta asociación ya no es posible hoy. El crecimiento y uso indiscriminado del automóvil —que fomenta políticas públicas erróneamente asociadas con la movilidad sostenible— genera efectos negativos enormes en los niveles económico, ambiental y social en México.

El reto consiste en proponer una solución al problema de movilidad urbana en México, mediante un enfoque que reduzca la congestión vehicular al simular de manera gráfica el tráfico, representando la salida de un sistema multi agentes.

Imagina una solución que implemente una de las siguientes estrategias de ejemplo:

Controlar y asignar los espacios de estacionamiento disponible en una zona de la ciudad, evitando así que los autos estén dando vueltas para encontrar estacionamiento.
Compartir tu vehículo con otras personas. Aumentando la ocupación de los vehículos, reduciría el número de vehículos en las calles.
Tomar las rutas menos congestionadas. Quizás no más las cortas, pero las rutas con menos tráfico. Más movilidad, menos consumo, menos contaminación.
Que permita a los semáforos coordinar sus tiempos y, así, reducir la congestión de un cruce. O, quizás, indicar en qué momento un vehículo va a cruzar una intersección y que de esta forma, el semáforo puede determinar el momento y duración de la luz verde.

Video: https://youtu.be/ZwiyyBWyVQk 

## Cómo correr el proyecto (Docker en WSL)

### Requisitos
- Windows con WSL (Ubuntu)
- Docker Engine y Docker Compose instalados dentro de WSL

### 1. Instalar Docker en WSL (solo la primera vez)

```bash
sudo apt update
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

Para usar Docker sin `sudo`:

```bash
sudo usermod -aG docker $USER
```

Después cierra WSL desde PowerShell con `wsl --shutdown` y vuelve a abrir la terminal.

Verifica la instalación:

```bash
docker run hello-world
docker compose version
```

### 2. Clonar y correr el proyecto

```bash
git clone https://github.com/a01571914-wq/Reto_Modelacion.git
cd Reto_Modelacion/BaseProject
docker compose up --build
```

Abre en el navegador: **http://localhost:5173**

| Servicio | Puerto |
|----------|--------|
| Backend (Flask / Mesa) | 8585 |
| Frontend (Vite / WebGL) | 5173 |

### 3. Correrlo de nuevo

```bash
cd Reto_Modelacion/BaseProject
docker compose up
```

Usa `docker compose up --build` si cambiaste código o dependencias.

### Comandos útiles

| Comando | Qué hace |
|---------|----------|
| `docker compose up -d` | Corre en segundo plano |
| `docker compose down` | Detiene los contenedores |
| `docker compose logs -f` | Muestra los logs |
| `sudo service docker start` | Inicia Docker si aparece `Cannot connect to the Docker daemon` |

### Problemas comunes
- **`permission denied ... docker.sock`**: tu usuario no está en el grupo `docker`. Corre `sudo usermod -aG docker $USER` y reinicia WSL con `wsl --shutdown`.
- **Conflicto con Docker Desktop**: si lo tienes instalado en Windows, desactiva su integración con WSL para no mezclar las dos instalaciones.