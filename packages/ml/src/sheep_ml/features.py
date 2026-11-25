import torch
from sheep_protocol import ARENA_H, ARENA_W

SCALE = 100.0  # world units to roughly unit range
NEAR = 200.0  # neighbour radius, same order as the sim perception radius
N_FEATURES = 14


def previous_tick(a: torch.Tensor) -> torch.Tensor:
    return torch.cat([a[:, :1], a[:, :-1]], dim=1)


def features(x: torch.Tensor) -> torch.Tensor:
    """Turns raw states of shape batch, ticks, sheep, 4 into N_FEATURES relative features per sheep and tick."""
    pos, vel = x[..., :2], x[..., 2:]
    n_sheep = x.shape[2]
    speed = vel.norm(dim=-1, keepdim=True)
    unit = vel / speed.clamp_min(1e-3)
    turn = 1 - (unit * previous_tick(unit)).sum(-1, keepdim=True)  # 0 straight on, 2 reversed

    flat = pos.flatten(0, 1)
    dist = torch.cdist(flat, flat).view(*pos.shape[:3], n_sheep)
    eye = torch.eye(n_sheep, dtype=torch.bool, device=x.device)
    near = ((dist < NEAR) & ~eye).float()
    n_near = near.sum(-1, keepdim=True)
    near_vel = (near @ vel) / n_near.clamp_min(1)
    nearest = dist.masked_fill(eye, float("inf")).min(-1, keepdim=True).values
    wall = torch.stack(
        [pos[..., 0], ARENA_W - pos[..., 0], pos[..., 1], ARENA_H - pos[..., 1]], -1
    ).amin(-1, keepdim=True)

    return torch.cat(
        [
            vel / SCALE,
            speed / SCALE,
            (speed - previous_tick(speed)) / SCALE,
            turn,
            (pos - pos.mean(2, keepdim=True)) / SCALE,
            (vel - vel.mean(2, keepdim=True)) / SCALE,
            (vel - near_vel) / SCALE,
            n_near / n_sheep,
            nearest / SCALE,
            wall / SCALE,
        ],
        dim=-1,
    )
