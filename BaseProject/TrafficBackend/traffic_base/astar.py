INF = 10**9


def a_star(graph, start, goal, extra_cost=None):
    
    # H = distancia Manhattan al destino (en el .cpp venía en la entrada)
    def H(node):
        return abs(node[0] - goal[0]) + abs(node[1] - goal[1])

    g = {start: 0}
    visited = set()
    parent = {start: None}

    while True:
        # Igual que tu for: el no visitado con menor g + H
        u = None
        for node in g:
            if node not in visited:
                if u is None or g[node] + H(node) < g[u] + H(u):
                    u = node

        if u is None:
            return []          # no hay ruta
        if u == goal:
            break
        visited.add(u)

        for v, w in graph.get(u, []):
            if extra_cost is not None:
                w += extra_cost(v)
            if g[u] + w < g.get(v, INF):
                g[v] = g[u] + w
                parent[v] = u

    path = []
    x = goal
    while x is not None:
        path.append(x)
        x = parent[x]
    path.reverse()
    return path
