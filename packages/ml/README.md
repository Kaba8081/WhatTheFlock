# sheep-ml

The guesser model, its features and the game rule, shared by `apps/server` and `apps/trainer`.

| Module        | What                                                                     |
| ------------- | ------------------------------------------------------------------------ |
| `data.py`     | load `RoundUpload` files into episodes, pad and mask a batch            |
| `features.py` | per sheep, per tick features from raw states                             |
| `model.py`    | `Guesser` (GRU + attention), `save`, `load`, masked loss                 |
| `game.py`     | the server's guess rule: `pick` and `simulate_game`                      |
| `adapt.py`    | the per match adapter for the dynamic guesser: `fine_tune`, `MatchAdapter` |

Torch comes from one of the extras, see the root README. Test with `moon run ml:test`.
