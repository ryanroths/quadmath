| Colour | Hex | L* | Nearest reserved colour (dE) | dE to gate orange | dE to gate green |
|---|---|---|---|---|---|
| cobalt | `#2E5AAC` | 39 | ghost slot 4 (34) | 125 | 107 |
| skyblue | `#5AA9E6` | 67 | own ghost (37) | 124 | 79 |
| lilac | `#C896E6` | 69 | ghost slot 4 (32) | 102 | 106 |
| stripe | `#FBEAA0` | 93 | edge lines (35) | 82 | 56 |
| navy | `#232B4A` | 18 | ghost slot 4 (67) | 110 | 97 |
| butter | `#FFE066` | 90 | ghost slot 3 (14) | 75 | 67 |
| violet | `#5B2E9E` | 31 | ghost slot 4 (31) | 122 | 135 |
| ruby | `#B5174E` | 40 | LAND NOW (46) | 56 | 125 |
| steel | `#C8CED8` | 83 | edge lines (15) | 98 | 63 |
| cedar | `#9C6B42` | 49 | edge lines (55) | 61 | 78 |
| lime | `#9CBF2B` | 73 | ghost slot 2 (34) | 97 | 50 |
| hedge | `#41651F` | 39 | gate green (52) | 98 | 52 |
| sage | `#86A23C` | 63 | gate green (44) | 92 | 44 |
| canopy | `#4A7128` | 43 | gate green (48) | 98 | 48 |
| pink | `#EC5C9F` | 60 | trick magenta (41) | 71 | 123 |
| water | `#2F8FC0` | 56 | own ghost (38) | 123 | 75 |

Gates over the ground and sky (WCAG contrast ratio / CIELAB dE):

| Behind the gate | Orange ring | Green ring | White next gate |
|---|---|---|---|
| cobalt `#2E5AAC` | 2.0 / 125 | 3.7 / 107 | 6.6 / 79 |
| skyblue `#5AA9E6` | 1.3 / 124 | 1.4 / 79 | 2.5 / 51 |
| lilac `#C896E6` | 1.4 / 102 | 1.3 / 106 | 2.3 / 56 |
| stripe `#FBEAA0` | 2.7 / 82 | 1.5 / 56 | 1.2 / 39 |
| sky zenith `#3F7FD8` | 1.2 / 128 | 2.3 / 102 | 4.0 / 70 |
| sky mid `#7DB3EE` | 1.5 / 120 | 1.2 / 79 | 2.2 / 45 |
| sky horizon `#DCEBF8` | 2.7 / 104 | 1.5 / 63 | 1.2 / 11 |
| tree line (canopy) `#4A7128` | 1.7 / 98 | 3.2 / 48 | 5.7 / 72 |
| hedge `#41651F` | 2.0 / 98 | 3.8 / 52 | 6.8 / 75 |

Structure colours against backgrounds (contrast ratio):

| Part | sky zenith | sky mid | sky horizon | cobalt | skyblue | lilac | stripe | tree line |
|---|---|---|---|---|---|---|---|---|
| navy | 3.5 | 6.3 | 11.4 | 2.1 | 5.4 | 5.9 | 11.5 | 2.4 |
| butter | 3.1 | 1.7 | 1.1 | 5.1 | 2.0 | 1.8 | 1.1 | 4.4 |
| violet | 2.2 | 4.1 | 7.4 | 1.4 | 3.5 | 3.8 | 7.5 | 1.6 |
| ruby | 1.6 | 3.0 | 5.4 | 1.0 | 2.6 | 2.8 | 5.4 | 1.2 |
| steel | 2.5 | 1.4 | 1.3 | 4.2 | 1.6 | 1.5 | 1.3 | 3.6 |
| lime | 1.9 | 1.0 | 1.7 | 3.1 | 1.2 | 1.1 | 1.8 | 2.7 |
| sage | 1.4 | 1.3 | 2.4 | 2.3 | 1.1 | 1.2 | 2.4 | 2.0 |
| pink | 1.3 | 1.4 | 2.6 | 2.1 | 1.3 | 1.4 | 2.6 | 1.8 |

Colours actually on thin flyable boxes (two sides <= 0.25 m, long side >= 0.5 m), from layout.py, against backgrounds:

| Colour | Thin boxes high (>= 2 m) / low | sky zenith | sky mid | sky horizon | cobalt | skyblue | lilac | stripe | tree line |
|---|---|---|---|---|---|---|---|---|---|
| navy | 22 / 48 | 3.5 | 6.3 | 11.4 | 2.1 | 5.4 | 5.9 | 11.5 | 2.4 |
| butter | 4 / 53 | 3.1 | 1.7 | 1.1 | 5.1 | 2.0 | 1.8 | 1.1 | 4.4 |
| violet | 24 / 0 | 2.2 | 4.1 | 7.4 | 1.4 | 3.5 | 3.8 | 7.5 | 1.6 |
| lime | 0 / 22 | 1.9 | 1.0 | 1.7 | 3.1 | 1.2 | 1.1 | 1.8 | 2.7 |
| ruby | 7 / 4 | 1.6 | 3.0 | 5.4 | 1.0 | 2.6 | 2.8 | 5.4 | 1.2 |
| sage | 1 / 5 | 1.4 | 1.3 | 2.4 | 2.3 | 1.1 | 1.2 | 2.4 | 2.0 |
| steel | 0 / 4 | 2.5 | 1.4 | 1.3 | 4.2 | 1.6 | 1.5 | 1.3 | 3.6 |
| pink | 0 / 2 | 1.3 | 1.4 | 2.6 | 2.1 | 1.3 | 1.4 | 2.6 | 1.8 |

HUD text and beacon over the sky (no text-shadow counted):

- trick magenta `#FF2BD6`: sky zenith 1.3, sky mid 1.5, sky horizon 2.6, water 1.1
- trick cyan `#00F0FF`: sky zenith 2.8, sky mid 1.6, sky horizon 1.2, water 2.6
- toast orange `#FF4D1A`: sky zenith 1.2, sky mid 1.5, sky horizon 2.7, water 1.1
- beacon `#AAFFFF`: sky zenith 3.5, sky mid 1.9, sky horizon 1.1, water 3.2
