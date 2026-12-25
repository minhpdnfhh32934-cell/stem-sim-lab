"""Builds tests/golden/physics.json — 30 Vietnamese textbook-style physics problems.

Each item has:
  - text: the problem (original wording, SGK style)
  - topic: expected topic id ("unsupported" if the app must refuse)
  - quantities: what a correct extraction contains (value/unit as WRITTEN in the text + quote)
  - missing: required parameters the problem does not give (the app must ask, not guess)
  - answers: expected results in SI, computed HERE with independent textbook formulas
    (not with the app's TypeScript code), so the test is a genuine cross-check.

Also writes data/practice_physics.json, the problems a learner answers in the "Thử thách" tab
(#477): those of the same list that the app supports in full, without their results.

Run:  python scripts/golden/make_physics_golden.py
"""
import json
import math
import pathlib

from scipy.constants import elementary_charge, epsilon_0
from scipy.special import ellipk

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "golden" / "physics.json"
PRACTICE_OUT = ROOT / "data" / "practice_physics.json"
KMH = 1000 / 3600
D = math.pi / 180


def q(key, value, unit, quote):
    return {"key": key, "value": value, "unit": unit, "quote": quote}


items = []


def add(id_, text, topic, quantities, answers=None, missing=None, unsupported=False):
    items.append(
        {
            "id": id_,
            "text": text,
            "topic": topic,
            "quantities": quantities,
            "missing": missing or [],
            "answers": answers or {},
            "expectUnsupportedParts": unsupported,
        }
    )


# --- Chuyển động thẳng đều -------------------------------------------------
add(
    "cd-01",
    "Hai ô tô xuất phát cùng lúc từ hai điểm A và B cách nhau 120 km, chuyển động thẳng đều ngược chiều nhau. Xe đi từ A có vận tốc 50 km/h, xe đi từ B có vận tốc 70 km/h. Hỏi sau bao lâu hai xe gặp nhau và chỗ gặp cách A bao xa?",
    "uniformMotion",
    [
        q("twoBodies", 1, "1", "Hai ô tô"),
        q("xB", 120, "km", "cách nhau 120 km"),
        q("vA", 50, "km/h", "vận tốc 50 km/h"),
        q("vB", -70, "km/h", "vận tốc 70 km/h"),
    ],
    {"meet_time": 120 / (50 + 70) * 3600, "meet_position": 50 * (120 / 120) * 1000},
)
add(
    "cd-02",
    "Lúc 7 giờ, một xe máy đi từ A với vận tốc 36 km/h. Cùng lúc đó một ô tô xuất phát từ B cách A 18 km, đi cùng chiều với xe máy với vận tốc 18 km/h. Hỏi sau bao lâu xe máy đuổi kịp ô tô và chỗ gặp cách A bao xa?",
    "uniformMotion",
    [
        q("twoBodies", 1, "1", "một ô tô"),
        q("vA", 36, "km/h", "vận tốc 36 km/h"),
        q("xB", 18, "km", "cách A 18 km"),
        q("vB", 18, "km/h", "vận tốc 18 km/h"),
    ],
    {"meet_time": 18 / (36 - 18) * 3600, "meet_position": 36 * 1.0 * 1000},
)

# --- Chuyển động thẳng biến đổi đều ----------------------------------------
add(
    "bd-01",
    "Một ô tô đang chạy với vận tốc 72 km/h thì hãm phanh, chuyển động chậm dần đều với gia tốc có độ lớn 2 m/s². Tính thời gian từ lúc hãm phanh đến khi xe dừng hẳn và quãng đường xe đi được trong thời gian đó.",
    "uniformAcceleration",
    [q("vA", 72, "km/h", "vận tốc 72 km/h"), q("aA", -2, "m/s^2", "gia tốc có độ lớn 2 m/s²")],
    {"stop_time_A": 20 / 2, "stop_distance_A": 20**2 / (2 * 2)},
)
add(
    "bd-02",
    "Một vật bắt đầu chuyển động nhanh dần đều từ trạng thái nghỉ với gia tốc 0,5 m/s². Tính vận tốc và quãng đường vật đi được sau 10 s.",
    "uniformAcceleration",
    [
        q("vA", 0, "m/s", "từ trạng thái nghỉ"),
        q("aA", 0.5, "m/s^2", "gia tốc 0,5 m/s²"),
        q("tEnd", 10, "s", "sau 10 s"),
    ],
    {"v_end_A": 0.5 * 10, "x_end_A": 0.5 * 0.5 * 100, "distance_A": 25},
)
add(
    "bd-03",
    "Một đoàn tàu đang chuyển động với vận tốc 36 km/h thì tăng tốc, chuyển động nhanh dần đều với gia tốc 0,1 m/s². Tính vận tốc của tàu và quãng đường tàu đi được sau 1 phút.",
    "uniformAcceleration",
    [
        q("vA", 36, "km/h", "vận tốc 36 km/h"),
        q("aA", 0.1, "m/s^2", "gia tốc 0,1 m/s²"),
        q("tEnd", 1, "min", "sau 1 phút"),
    ],
    {"v_end_A": 10 + 0.1 * 60, "x_end_A": 10 * 60 + 0.5 * 0.1 * 3600},
)

# --- Rơi tự do / ném thẳng đứng ---------------------------------------------
add(
    "rt-01",
    "Thả rơi tự do một vật từ độ cao 80 m so với mặt đất. Lấy g = 10 m/s². Tính thời gian rơi và vận tốc của vật khi chạm đất.",
    "freeFall",
    [q("h0", 80, "m", "độ cao 80 m"), q("g", 10, "m/s^2", "g = 10 m/s²"), q("v0", 0, "m/s", "Thả rơi tự do")],
    {"time_of_flight": math.sqrt(2 * 80 / 10), "impact_speed": math.sqrt(2 * 10 * 80)},
)
add(
    "rt-02",
    "Từ độ cao 25 m, một vật được ném thẳng đứng lên trên với vận tốc 20 m/s. Bỏ qua sức cản không khí, lấy g = 10 m/s². Tính độ cao cực đại vật đạt được và thời gian từ lúc ném đến khi vật chạm đất.",
    "freeFall",
    [q("h0", 25, "m", "độ cao 25 m"), q("v0", 20, "m/s", "vận tốc 20 m/s"), q("g", 10, "m/s^2", "g = 10 m/s²")],
    {
        "max_height": 25 + 20**2 / (2 * 10),
        "time_of_flight": (20 + math.sqrt(20**2 + 2 * 10 * 25)) / 10,
        "impact_speed": math.sqrt(20**2 + 2 * 10 * 25),
    },
)
add(
    "rt-03",
    "Một hòn đá rơi tự do từ miệng một cái giếng. Sau 2 s thì hòn đá chạm đáy giếng. Lấy g = 10 m/s². Tính độ sâu của giếng.",
    "freeFall",
    [q("g", 10, "m/s^2", "g = 10 m/s²")],
    missing=["h0"],
    unsupported=True,
)

# --- Ném ngang ----------------------------------------------------------------
add(
    "nn-01",
    "Một vật được ném theo phương ngang từ độ cao 45 m với vận tốc ban đầu 15 m/s. Lấy g = 10 m/s². Tính thời gian chuyển động và tầm xa của vật.",
    "horizontalProjectile",
    [q("h0", 45, "m", "độ cao 45 m"), q("v0", 15, "m/s", "vận tốc ban đầu 15 m/s"), q("g", 10, "m/s^2", "g = 10 m/s²")],
    {"time_of_flight": 3.0, "range": 45.0, "impact_speed": math.sqrt(15**2 + 30**2)},
)
add(
    "nn-02",
    "Từ đỉnh một tháp cao 20 m, người ta ném ngang một hòn đá với vận tốc 10 m/s. Lấy g = 9,8 m/s². Hỏi hòn đá chạm đất cách chân tháp bao xa?",
    "horizontalProjectile",
    [q("h0", 20, "m", "tháp cao 20 m"), q("v0", 10, "m/s", "vận tốc 10 m/s"), q("g", 9.8, "m/s^2", "g = 9,8 m/s²")],
    {"time_of_flight": math.sqrt(40 / 9.8), "range": 10 * math.sqrt(40 / 9.8)},
)

# --- Ném xiên -----------------------------------------------------------------
add(
    "nx-01",
    "Một quả bóng được đá từ mặt đất với vận tốc 20 m/s theo hướng hợp với phương ngang góc 30°. Lấy g = 10 m/s². Tính tầm xa và độ cao cực đại của quả bóng.",
    "obliqueProjectile",
    [q("v0", 20, "m/s", "vận tốc 20 m/s"), q("angle", 30, "deg", "góc 30°"), q("g", 10, "m/s^2", "g = 10 m/s²")],
    {
        "range": 20**2 * math.sin(60 * D) / 10,
        "max_height": (20 * math.sin(30 * D)) ** 2 / (2 * 10),
        "time_of_flight": 2 * 20 * math.sin(30 * D) / 10,
    },
)
vy = 10 * math.sin(45 * D)
t9 = (vy + math.sqrt(vy**2 + 2 * 9.8 * 10)) / 9.8
add(
    "nx-02",
    "Từ độ cao 10 m, một vật được ném xiên lên với vận tốc 10 m/s, góc ném 45° so với phương ngang. Lấy g = 9,8 m/s². Tính thời gian bay và tầm xa của vật.",
    "obliqueProjectile",
    [
        q("h0", 10, "m", "độ cao 10 m"),
        q("v0", 10, "m/s", "vận tốc 10 m/s"),
        q("angle", 45, "deg", "góc ném 45°"),
        q("g", 9.8, "m/s^2", "g = 9,8 m/s²"),
    ],
    {"time_of_flight": t9, "range": 10 * math.cos(45 * D) * t9},
)

# --- Định luật Newton ----------------------------------------------------------
add(
    "nt-01",
    "Một vật khối lượng 4 kg đặt trên mặt sàn nằm ngang được kéo bằng lực 20 N theo phương ngang. Hệ số ma sát trượt giữa vật và sàn là 0,25. Lấy g = 10 m/s². Tính gia tốc của vật.",
    "newtonLaws",
    [
        q("m", 4, "kg", "khối lượng 4 kg"),
        q("F", 20, "N", "lực 20 N"),
        q("mu", 0.25, "1", "0,25"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"acceleration": (20 - 0.25 * 40) / 4, "normal_force": 40.0, "friction": 10.0},
)
add(
    "nt-02",
    "Kéo một thùng hàng 10 kg trượt trên sàn ngang bằng lực 50 N hợp với phương ngang góc 30°. Hệ số ma sát trượt là 0,2. Lấy g = 10 m/s². Tính gia tốc của thùng hàng.",
    "newtonLaws",
    [
        q("m", 10, "kg", "thùng hàng 10 kg"),
        q("F", 50, "N", "lực 50 N"),
        q("beta", 30, "deg", "góc 30°"),
        q("mu", 0.2, "1", "0,2"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {
        "normal_force": 100 - 50 * math.sin(30 * D),
        "acceleration": (50 * math.cos(30 * D) - 0.2 * (100 - 25)) / 10,
    },
)

# --- Mặt phẳng nghiêng ----------------------------------------------------------
a12 = 10 * (math.sin(30 * D) - 0.1 * math.cos(30 * D))
add(
    "mpn-01",
    "Một vật trượt không vận tốc đầu từ đỉnh một mặt phẳng nghiêng dài 10 m, nghiêng góc 30° so với phương ngang. Hệ số ma sát trượt là 0,1. Lấy g = 10 m/s². Tính gia tốc của vật, thời gian trượt hết dốc và vận tốc của vật ở chân mặt phẳng nghiêng.",
    "inclinedPlane",
    [
        q("length", 10, "m", "dài 10 m"),
        q("theta", 30, "deg", "góc 30°"),
        q("muK", 0.1, "1", "0,1"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
        q("v0", 0, "m/s", "không vận tốc đầu"),
    ],
    {"acceleration": -a12, "time_end": math.sqrt(2 * 10 / a12), "speed_end": math.sqrt(2 * a12 * 10)},
)
a13 = 9.8 * math.sin(60 * D)
add(
    "mpn-02",
    "Một vật nhỏ trượt không ma sát, không vận tốc đầu từ đỉnh một dốc nghiêng 60° dài 2 m. Lấy g = 9,8 m/s². Tính vận tốc của vật ở chân dốc.",
    "inclinedPlane",
    [
        q("theta", 60, "deg", "nghiêng 60°"),
        q("length", 2, "m", "dài 2 m"),
        q("g", 9.8, "m/s^2", "g = 9,8 m/s²"),
        q("muK", 0, "1", "không ma sát"),
        q("muS", 0, "1", "không ma sát"),
        q("v0", 0, "m/s", "không vận tốc đầu"),
    ],
    {"speed_end": math.sqrt(2 * a13 * 2), "time_end": math.sqrt(4 / a13)},
)

# --- Ròng rọc ------------------------------------------------------------------
add(
    "rr-01",
    "Máy Atwood gồm hai vật khối lượng 3 kg và 2 kg treo ở hai đầu một sợi dây vắt qua ròng rọc cố định. Bỏ qua khối lượng của dây, ròng rọc và mọi ma sát. Lấy g = 10 m/s². Tính gia tốc của hệ và lực căng dây.",
    "pulley",
    [
        q("config", 0, "1", "Máy Atwood"),
        q("m1", 3, "kg", "3 kg"),
        q("m2", 2, "kg", "2 kg"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"acceleration": (2 - 3) * 10 / 5, "tension": 2 * 3 * 2 * 10 / 5},
)
add(
    "rr-02",
    "Vật m1 = 2 kg đặt trên mặt bàn nằm ngang, được nối với vật m2 = 0,5 kg bằng sợi dây nhẹ vắt qua ròng rọc ở mép bàn; vật m2 treo thẳng đứng. Hệ số ma sát giữa m1 và mặt bàn là 0,1. Lấy g = 10 m/s². Tính gia tốc của hệ và lực căng dây.",
    "pulley",
    [
        q("config", 1, "1", "đặt trên mặt bàn nằm ngang"),
        q("m1", 2, "kg", "m1 = 2 kg"),
        q("m2", 0.5, "kg", "m2 = 0,5 kg"),
        q("muK", 0.1, "1", "0,1"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"acceleration": (0.5 * 10 - 0.1 * 2 * 10) / 2.5, "tension": 0.5 * (10 - 1.2)},
)
add(
    "rr-03",
    "Vật m1 = 1 kg nằm trên mặt phẳng nghiêng góc 30°, được nối qua ròng rọc ở đỉnh dốc với vật m2 = 1 kg treo thẳng đứng. Bỏ qua ma sát. Lấy g = 10 m/s². Tính gia tốc của hệ và lực căng dây.",
    "pulley",
    [
        q("config", 2, "1", "nằm trên mặt phẳng nghiêng"),
        q("m1", 1, "kg", "m1 = 1 kg"),
        q("m2", 1, "kg", "m2 = 1 kg"),
        q("theta", 30, "deg", "góc 30°"),
        q("muS", 0, "1", "Bỏ qua ma sát"),
        q("muK", 0, "1", "Bỏ qua ma sát"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"acceleration": (10 - 10 * 0.5) / 2, "tension": 1 * (10 - 2.5)},
)

# --- Lò xo ----------------------------------------------------------------------
add(
    "lx-01",
    "Một lò xo có độ cứng 100 N/m, chiều dài tự nhiên 30 cm, được treo thẳng đứng. Treo vào đầu dưới của lò xo một vật khối lượng 200 g. Lấy g = 10 m/s². Tính độ dãn của lò xo và chiều dài của lò xo khi vật cân bằng.",
    "hookeSpring",
    [
        q("vertical", 1, "1", "treo thẳng đứng"),
        q("k", 100, "N/m", "độ cứng 100 N/m"),
        q("l0", 30, "cm", "chiều dài tự nhiên 30 cm"),
        q("m", 200, "g", "khối lượng 200 g"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"static_extension": 0.2 * 10 / 100, "length_eq": 0.30 + 0.02, "spring_force": 2.0},
)
add(
    "lx-02",
    "Treo một vật khối lượng 500 g vào một lò xo thì lò xo dãn ra 5 cm. Lấy g = 10 m/s². Tính độ cứng của lò xo.",
    "hookeSpring",
    [q("m", 500, "g", "500 g"), q("g", 10, "m/s^2", "g = 10 m/s²")],
    missing=["k"],
    unsupported=True,
)
add(
    "lx-03",
    "Con lắc lò xo nằm ngang gồm vật nặng 100 g và lò xo có độ cứng 40 N/m. Kéo vật ra khỏi vị trí cân bằng 4 cm rồi thả nhẹ. Tính chu kì, biên độ và tốc độ cực đại của vật.",
    "springPendulum",
    [
        q("vertical", 0, "1", "nằm ngang"),
        q("m", 100, "g", "vật nặng 100 g"),
        q("k", 40, "N/m", "độ cứng 40 N/m"),
        q("x0", 4, "cm", "4 cm"),
        q("v0", 0, "m/s", "rồi thả nhẹ"),
    ],
    {
        "period": 2 * math.pi * math.sqrt(0.1 / 40),
        "omega": math.sqrt(40 / 0.1),
        "amplitude": 0.04,
        "v_max": math.sqrt(40 / 0.1) * 0.04,
    },
)
add(
    "lx-04",
    "Một con lắc lò xo gồm vật khối lượng 250 g và lò xo có độ cứng 100 N/m dao động điều hòa. Tính tần số góc và chu kì dao động.",
    "springPendulum",
    [q("m", 250, "g", "khối lượng 250 g"), q("k", 100, "N/m", "độ cứng 100 N/m")],
    {"omega": 20.0, "period": 2 * math.pi / 20},
)

# --- Con lắc đơn ----------------------------------------------------------------
add(
    "cld-01",
    "Một con lắc đơn có chiều dài 1 m dao động với biên độ góc 6° tại nơi có g = 9,8 m/s². Tính chu kì dao động theo công thức gần đúng và so sánh với chu kì chính xác.",
    "simplePendulum",
    [q("L", 1, "m", "chiều dài 1 m"), q("theta0", 6, "deg", "biên độ góc 6°"), q("g", 9.8, "m/s^2", "g = 9,8 m/s²")],
    {
        "period_small": 2 * math.pi * math.sqrt(1 / 9.8),
        "period": 4 * math.sqrt(1 / 9.8) * float(ellipk(math.sin(3 * D) ** 2)),
    },
)
add(
    "cld-02",
    "Một con lắc đơn dài 2 m, vật nặng 100 g được kéo lệch khỏi phương thẳng đứng một góc 60° rồi thả nhẹ. Lấy g = 10 m/s². Tính tốc độ của vật khi đi qua vị trí cân bằng và lực căng dây lúc đó.",
    "simplePendulum",
    [
        q("L", 2, "m", "dài 2 m"),
        q("m", 100, "g", "vật nặng 100 g"),
        q("theta0", 60, "deg", "góc 60°"),
        q("omega0", 0, "rad/s", "rồi thả nhẹ"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"v_max": math.sqrt(2 * 10 * 2 * (1 - 0.5)), "tension_max": 0.1 * 10 * (3 - 2 * 0.5)},
)

# --- Bảo toàn cơ năng ------------------------------------------------------------
add(
    "cn-01",
    "Một vật nhỏ được thả trượt không vận tốc đầu từ độ cao 5 m trên một máng cong nhẵn. Lấy g = 10 m/s². Tính tốc độ của vật tại điểm thấp nhất của máng.",
    "energyConservation",
    [
        q("shape", 0, "1", "máng cong nhẵn"),
        q("H", 5, "m", "độ cao 5 m"),
        q("v0", 0, "m/s", "không vận tốc đầu"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"v_low": math.sqrt(2 * 10 * 5)},
)

# --- Va chạm ----------------------------------------------------------------------
add(
    "vc-01",
    "Quả cầu 1 khối lượng 2 kg chuyển động với vận tốc 4 m/s đến va chạm đàn hồi xuyên tâm với quả cầu 2 khối lượng 1 kg đang đứng yên. Tính vận tốc của hai quả cầu sau va chạm.",
    "collisions",
    [
        q("mode", 0, "1", "xuyên tâm"),
        q("m1", 2, "kg", "khối lượng 2 kg"),
        q("v1", 4, "m/s", "vận tốc 4 m/s"),
        q("m2", 1, "kg", "khối lượng 1 kg"),
        q("v2", 0, "m/s", "đang đứng yên"),
        q("e", 1, "1", "va chạm đàn hồi"),
    ],
    {"v1x_after": (2 - 1) * 4 / 3, "v2x_after": 2 * 2 * 4 / 3, "momentum": 8.0},
)
add(
    "vc-02",
    "Một viên bi khối lượng 0,5 kg đang chuyển động với vận tốc 6 m/s thì va chạm mềm với viên bi thứ hai khối lượng 1 kg đang đứng yên. Sau va chạm hai viên bi dính vào nhau. Tính vận tốc của chúng sau va chạm.",
    "collisions",
    [
        q("m1", 0.5, "kg", "khối lượng 0,5 kg"),
        q("v1", 6, "m/s", "vận tốc 6 m/s"),
        q("m2", 1, "kg", "khối lượng 1 kg"),
        q("v2", 0, "m/s", "đang đứng yên"),
        q("e", 0, "1", "va chạm mềm"),
    ],
    {"v1x_after": 3 / 1.5, "v2x_after": 3 / 1.5},
)
add(
    "vc-03",
    "Hai xe lăn khối lượng 3 kg và 2 kg chuyển động ngược chiều nhau với tốc độ lần lượt là 2 m/s và 3 m/s rồi va chạm mềm. Tính vận tốc của hai xe sau va chạm.",
    "collisions",
    [
        q("m1", 3, "kg", "3 kg"),
        q("m2", 2, "kg", "2 kg"),
        q("v1", 2, "m/s", "2 m/s"),
        q("v2", -3, "m/s", "3 m/s"),
        q("e", 0, "1", "va chạm mềm"),
    ],
    {"v1x_after": 0.0, "v2x_after": 0.0, "momentum": 0.0},
)

# "Bỏ qua ma sát" says nothing about the impact offset b: b must not be read from it.
add(
    "vc-04",
    "Quả cầu 1 khối lượng 2 kg chuyển động với vận tốc 3 m/s đến va chạm xiên, hoàn toàn đàn hồi với quả cầu 2 khối lượng 1 kg đang đứng yên. Bỏ qua ma sát. Tính động lượng và động năng của hệ sau va chạm.",
    "collisions",
    [
        q("mode", 1, "1", "va chạm xiên"),
        q("m1", 2, "kg", "khối lượng 2 kg"),
        q("v1", 3, "m/s", "vận tốc 3 m/s"),
        q("m2", 1, "kg", "khối lượng 1 kg"),
        q("v2", 0, "m/s", "đang đứng yên"),
        q("e", 1, "1", "hoàn toàn đàn hồi"),
    ],
    {"momentum": 2 * 3, "ke_before": 0.5 * 2 * 3**2, "ke_after": 0.5 * 2 * 3**2},
)

# --- Chuyển động tròn đều -----------------------------------------------------------
# mode: 0 = biết v, 1 = biết ω, 2 = biết T, 3 = biết f. ω = v/r = 2π/T = 2πf, a_ht = ω²r, F_ht = m·a_ht.
add(
    "ucm-01",
    "Một vật nhỏ chuyển động tròn đều trên đường tròn bán kính 2 m với tốc độ 4 m/s. Tính tốc độ góc, chu kì và gia tốc hướng tâm của vật.",
    "uniformCircularMotion",
    [q("mode", 0, "1", "tốc độ 4 m/s"), q("r", 2, "m", "bán kính 2 m"), q("v", 4, "m/s", "tốc độ 4 m/s")],
    {"omega": 4 / 2, "period": 2 * math.pi * 2 / 4, "a_c": 4**2 / 2},
)
add(
    "ucm-02",
    "Một đĩa tròn quay đều với tốc độ 120 vòng/phút. Một điểm trên đĩa cách trục quay 15 cm. Tính tốc độ góc, tốc độ dài và gia tốc hướng tâm của điểm đó.",
    "uniformCircularMotion",
    [q("mode", 3, "1", "120 vòng/phút"), q("f", 120, "rev/min", "120 vòng/phút"), q("r", 15, "cm", "15 cm")],
    {
        "omega": 2 * math.pi * 120 / 60,
        "speed": 2 * math.pi * 120 / 60 * 0.15,
        "a_c": (2 * math.pi * 120 / 60) ** 2 * 0.15,
    },
)
add(
    "ucm-03",
    "Một chất điểm chuyển động tròn đều với chu kì 0,5 s trên quỹ đạo bán kính 40 cm. Tính tần số, tốc độ góc và gia tốc hướng tâm của chất điểm.",
    "uniformCircularMotion",
    [q("mode", 2, "1", "chu kì 0,5 s"), q("T", 0.5, "s", "chu kì 0,5 s"), q("r", 40, "cm", "bán kính 40 cm")],
    {"frequency": 1 / 0.5, "omega": 2 * math.pi / 0.5, "a_c": (2 * math.pi / 0.5) ** 2 * 0.4},
)
add(
    "ucm-04",
    "Một vật khối lượng 200 g gắn ở đầu một sợi dây, quay đều trên mặt bàn nhẵn theo đường tròn bán kính 50 cm với tốc độ góc 6 rad/s. Tính gia tốc hướng tâm và lực hướng tâm tác dụng lên vật.",
    "uniformCircularMotion",
    [
        q("mode", 1, "1", "tốc độ góc 6 rad/s"),
        q("m", 200, "g", "khối lượng 200 g"),
        q("r", 50, "cm", "bán kính 50 cm"),
        q("omega", 6, "rad/s", "tốc độ góc 6 rad/s"),
    ],
    {"a_c": 6**2 * 0.5, "force": 0.2 * 6**2 * 0.5},
)

# --- Sóng cơ: sóng ngang, sóng dọc (VL11 Bài 8–9) -------------------------------------
# Một nguồn O, sóng hình sin truyền theo Ox: T = 1/f, λ = v/f, t_M = OM/v, Δφ = 2π·OM/λ.
# kind: 0 = sóng ngang (mặt nước, sợi dây), 1 = sóng dọc (lò xo, âm).
add(
    "sg-01",
    "Một sóng ngang truyền trên một sợi dây đàn hồi rất dài với tốc độ 4 m/s. Nguồn sóng O dao động với tần số 2 Hz và biên độ 3 cm. Điểm M trên dây cách O một đoạn 5 m. Tính bước sóng, thời gian sóng truyền từ O tới M và độ lệch pha của M so với O.",
    "travellingWave",
    [
        q("kind", 0, "1", "sóng ngang"),
        q("v", 4, "m/s", "tốc độ 4 m/s"),
        q("f", 2, "Hz", "tần số 2 Hz"),
        q("A", 3, "cm", "biên độ 3 cm"),
        q("xM", 5, "m", "cách O một đoạn 5 m"),
    ],
    {"T": 0.5, "lambda": 4 / 2, "tM": 5 / 4, "lag": 2 * math.pi * 5 / 2},
)
add(
    "sg-02",
    "Một sóng dọc truyền dọc theo một lò xo dài với tốc độ 1,5 m/s, nguồn dao động với tần số 5 Hz. Tính chu kì và bước sóng của sóng trên lò xo.",
    "travellingWave",
    [
        q("kind", 1, "1", "sóng dọc"),
        q("v", 1.5, "m/s", "tốc độ 1,5 m/s"),
        q("f", 5, "Hz", "tần số 5 Hz"),
    ],
    {"T": 0.2, "lambda": 1.5 / 5},
)

# --- Thế năng điện, điện thế (VL11 Bài 19–20) --------------------------------------------
# Bản âm là mốc: E = U/d, V = E·h, A_MN = q(V_M − V_N).
add(
    "dt-01",
    "Hai bản kim loại phẳng song song cách nhau 4 cm được nối với nguồn có hiệu điện thế 36 V. Điểm M cách bản âm 1 cm; chọn bản âm làm mốc điện thế. Tính cường độ điện trường giữa hai bản, điện thế tại M và công của lực điện khi điện tích q = 2 nC đi từ M tới bản âm.",
    "electricPotential",
    [
        q("d", 4, "cm", "cách nhau 4 cm"),
        q("U", 36, "V", "hiệu điện thế 36 V"),
        q("hM", 1, "cm", "cách bản âm 1 cm"),
        q("q", 2, "nC", "q = 2 nC"),
    ],
    {"E": 36 / 0.04, "VM": 36 / 0.04 * 0.01, "A": 2e-9 * 36 / 0.04 * 0.01},
)

# --- Tụ điện (VL11 Bài 21) -----------------------------------------------------------------
# Nối tiếp 1/C = Σ 1/Ci, song song C = Σ Ci, Q = CU, W = CU²/2. mode: 0 một tụ, 1 nối tiếp, 2 song song.
add(
    "tu-01",
    "Có ba tụ điện có điện dung 2 µF, 3 µF và 4 µF ghép nối tiếp rồi mắc vào nguồn có hiệu điện thế 26 V. Tính điện dung, điện tích và năng lượng của bộ tụ.",
    "capacitor",
    [
        q("mode", 1, "1", "ghép nối tiếp"),
        q("count", 3, "1", "ba tụ điện"),
        q("C1", 2, "uF", "2 µF"),
        q("C2", 3, "uF", "3 µF"),
        q("C3", 4, "uF", "4 µF"),
        q("U", 26, "V", "hiệu điện thế 26 V"),
    ],
    {
        "C": 1 / (1 / 2e-6 + 1 / 3e-6 + 1 / 4e-6),
        "Q": 26 / (1 / 2e-6 + 1 / 3e-6 + 1 / 4e-6),
        "W": 0.5 * 26**2 / (1 / 2e-6 + 1 / 3e-6 + 1 / 4e-6),
    },
)
add(
    "tu-02",
    "Trên vỏ một tụ điện có ghi 5 µF – 100 V. Mắc tụ vào hiệu điện thế 40 V. Tính điện tích và năng lượng của tụ.",
    "capacitor",
    [
        q("mode", 0, "1", "một tụ điện"),
        q("C1", 5, "uF", "5 µF"),
        q("Umax", 100, "V", "100 V"),
        q("U", 40, "V", "hiệu điện thế 40 V"),
    ],
    {"Q": 5e-6 * 40, "W": 0.5 * 5e-6 * 40**2},
)

# --- Cường độ dòng điện (VL11 Bài 22) ------------------------------------------------------
# I = Δq/Δt, I = Snve, S = πd²/4; dây đồng n = 8,45·10²⁸ electron/m³ (mặc định, SGK tr. 93).
add(
    "cd-01",
    "Một dây đồng tiết diện tròn đường kính 1 mm có dòng điện 2 A chạy qua. Tính điện lượng chuyển qua tiết diện dây trong 10 s và tốc độ dịch chuyển có hướng của các electron tự do.",
    "electricCurrent",
    [
        q("d", 1, "mm", "đường kính 1 mm"),
        q("I", 2, "A", "dòng điện 2 A"),
        q("dt", 10, "s", "trong 10 s"),
    ],
    {"dq": 2 * 10, "v": 2 / (8.45e28 * math.pi * 1e-3**2 / 4 * elementary_charge)},
)

# --- Sóng dừng trên dây ------------------------------------------------------------
# Hai đầu cố định: L = n·λ/2, f_n = n·v/(2L), λ = v/f, v = √(F/μ).
# mode: 0 = tìm f (biết L, v, n), 1 = tìm v (biết L, f, n), 2 = tìm n (biết L, f, v); vFrom 1 = v từ F, μ.
add(
    "swv-01",
    "Một sợi dây đàn hồi dài 1,5 m có hai đầu cố định. Sóng truyền trên dây với tốc độ 30 m/s. Khi trên dây có sóng dừng với 5 bụng sóng thì tần số dao động của dây là bao nhiêu? Tính bước sóng.",
    "standingWave",
    [
        q("mode", 0, "1", "tần số dao động của dây là bao nhiêu"),
        q("L", 1.5, "m", "dài 1,5 m"),
        q("v", 30, "m/s", "tốc độ 30 m/s"),
        q("n", 5, "1", "5 bụng sóng"),
    ],
    {"frequency": 5 * 30 / (2 * 1.5), "wavelength": 2 * 1.5 / 5, "nodes": 5 + 1},
)
add(
    "swv-02",
    "Một sợi dây dài 80 cm, hai đầu cố định, được rung với tần số 100 Hz thì trên dây có sóng dừng với 4 bó sóng. Tính bước sóng và tốc độ truyền sóng trên dây.",
    "standingWave",
    [
        q("mode", 1, "1", "tốc độ truyền sóng trên dây"),
        q("L", 80, "cm", "dài 80 cm"),
        q("f", 100, "Hz", "tần số 100 Hz"),
        q("n", 4, "1", "4 bó sóng"),
    ],
    {"wavelength": 2 * 0.8 / 4, "speed": 2 * 0.8 / 4 * 100},
)
add(
    "swv-03",
    "Một sợi dây dài 1 m, hai đầu cố định, có mật độ dài 2 g/m và được căng bởi lực 3,2 N. Cho dây dao động với tần số 60 Hz. Tính tốc độ truyền sóng trên dây và số bó sóng quan sát được.",
    "standingWave",
    [
        q("mode", 2, "1", "số bó sóng"),
        q("vFrom", 1, "1", "được căng bởi lực 3,2 N"),
        q("L", 1, "m", "dài 1 m"),
        q("muL", 2, "g/m", "mật độ dài 2 g/m"),
        q("tension", 3.2, "N", "lực 3,2 N"),
        q("f", 60, "Hz", "tần số 60 Hz"),
    ],
    {
        "speed": math.sqrt(3.2 / 0.002),
        "harmonic": 2 * 1 * 60 / math.sqrt(3.2 / 0.002),
        "wavelength": math.sqrt(3.2 / 0.002) / 60,
    },
)

# Một đầu tự do: ngoài phạm vi của cảnh (chỉ hai đầu cố định) → unsupported_parts; số bụng không có.
add(
    "swv-04",
    "Một sợi dây đàn hồi dài 1,2 m treo thẳng đứng, đầu trên cố định, đầu dưới tự do. Sóng truyền trên dây với tốc độ 24 m/s. Tính tần số nhỏ nhất để trên dây có sóng dừng.",
    "standingWave",
    [q("L", 1.2, "m", "dài 1,2 m"), q("v", 24, "m/s", "tốc độ 24 m/s")],
    missing=["n"],
    unsupported=True,
)

# --- Giao thoa sóng hai nguồn (VL11 Bài 12) ------------------------------------------------------
# Hai nguồn cùng pha: cực đại khi d2 − d1 = kλ, cực tiểu khi d2 − d1 = (k + ½)λ; trên đoạn AB không kể
# A, B: −AB < d2 − d1 < AB. Đếm bằng phân số đúng (Fraction), không dùng số thực. Phách: f_b = |f1 − f2|.
# mode: 0 = cùng tần số, 1 = khác tần số (phách); waveFrom 1 = đề cho bước sóng λ.
from fractions import Fraction as Fr


def maxima_between(d, lam):
    r = Fr(d) / Fr(lam)
    return sum(1 for k in range(-int(r) - 1, int(r) + 2) if abs(Fr(k)) < r)


def minima_between(d, lam):
    r = Fr(d) / Fr(lam)
    return sum(1 for k in range(-int(r) - 2, int(r) + 2) if abs(Fr(k) + Fr(1, 2)) < r)


add(
    "int-01",
    "Trên mặt nước có hai nguồn kết hợp A, B cách nhau 10 cm, dao động cùng pha với tần số 20 Hz. Tốc độ truyền sóng trên mặt nước là 30 cm/s. Tính bước sóng, số điểm dao động với biên độ cực đại và số điểm đứng yên trên đoạn AB (không kể A, B).",
    "interference",
    [
        q("d", 10, "cm", "cách nhau 10 cm"),
        q("f", 20, "Hz", "tần số 20 Hz"),
        q("v", 30, "cm/s", "30 cm/s"),
    ],
    {
        "wavelength": 0.30 / 20,
        "maxima": maxima_between("10", Fr(30, 20)),
        "minima": minima_between("10", Fr(30, 20)),
    },
)
add(
    "int-02",
    "Ở mặt nước, hai nguồn kết hợp S₁, S₂ cách nhau 12 cm dao động cùng pha. Sóng trên mặt nước có bước sóng 1,6 cm. Tìm số vân cực đại và số vân cực tiểu giao thoa cắt đoạn S₁S₂ (không kể S₁, S₂).",
    "interference",
    [
        q("d", 12, "cm", "cách nhau 12 cm"),
        q("lambda", 1.6, "cm", "bước sóng 1,6 cm"),
    ],
    {
        "maxima": maxima_between("12", "1.6"),
        "minima": minima_between("12", "1.6"),
        "fringe_spacing": 0.016 / 2,
    },
    missing=["f"],
)
add(
    "int-03",
    "Ở mặt nước, hai nguồn kết hợp A, B cách nhau 10 cm dao động cùng pha với tần số 10 Hz và cùng biên độ 2 mm. Tốc độ truyền sóng là 30 cm/s. Điểm M ở mặt nước cách A 9 cm và cách B 12 cm. Tính biên độ dao động của phần tử nước tại M.",
    "interference",
    [
        q("d", 10, "cm", "cách nhau 10 cm"),
        q("f", 10, "Hz", "tần số 10 Hz"),
        q("a", 2, "mm", "biên độ 2 mm"),
        q("v", 30, "cm/s", "30 cm/s"),
        q("d1", 9, "cm", "cách A 9 cm"),
        q("d2", 12, "cm", "cách B 12 cm"),
    ],
    # λ = 3 cm, d2 − d1 = 3 cm = λ: M trên vân cực đại bậc 1, A_M = 2a.
    {"path_difference": 0.03, "order": 1, "amplitude_M": 2 * 0.002 * abs(math.cos(math.pi * 3 / 3))},
)
add(
    "int-04",
    "Hai nguồn sóng trên mặt nước dao động cùng biên độ với tần số 20 Hz và 22 Hz. Tốc độ truyền sóng là 40 cm/s. Tính tần số phách và chu kì phách của dao động tổng hợp tại một điểm trên mặt nước.",
    "interference",
    [
        q("f", 20, "Hz", "tần số 20 Hz"),
        q("f2", 22, "Hz", "22 Hz"),
        q("v", 40, "cm/s", "40 cm/s"),
    ],
    {"beat_frequency": abs(20 - 22), "beat_period": 1 / abs(20 - 22)},
    missing=["d"],
)

# Đề cho khoảng cách hai cực đại liên tiếp (= λ/2): AI không tự nhân đôi thành λ (ghi vào clarifications),
# nên app hỏi tốc độ truyền sóng; không có đáp số.
add(
    "int-06",
    "Ở mặt nước, hai nguồn kết hợp A, B cách nhau 9 cm dao động cùng pha với tần số 25 Hz. Khoảng cách giữa hai cực đại giao thoa liên tiếp trên đoạn AB là 1,5 cm. Tính tốc độ truyền sóng trên mặt nước.",
    "interference",
    [
        q("d", 9, "cm", "cách nhau 9 cm"),
        q("f", 25, "Hz", "tần số 25 Hz"),
    ],
    missing=["v"],
)

# Hai nguồn ngược pha: ngoài phạm vi của cảnh (chỉ hai nguồn cùng pha) → unsupported_parts.
add(
    "int-05",
    "Hai nguồn kết hợp A, B cách nhau 8 cm trên mặt nước dao động ngược pha với tần số 25 Hz. Tốc độ truyền sóng là 50 cm/s. Tính số điểm dao động với biên độ cực đại trên đoạn AB.",
    "interference",
    [
        q("d", 8, "cm", "cách nhau 8 cm"),
        q("f", 25, "Hz", "tần số 25 Hz"),
        q("v", 50, "cm/s", "50 cm/s"),
    ],
    unsupported=True,
)

# --- Điện trường của điện tích điểm --------------------------------------------------
# q1 ở gốc O, q2 trên trục Ox, M = (xP, yP) với yP = 0 mặc định. k mặc định = 1/(4πε₀) (SciPy);
# "lấy k = 9.10⁹" thì dùng số của đề. E = k|q|/r², F = |q0|·E, F12 = k|q1·q2|/r², tụ phẳng E = U/d.
K_C = 1 / (4 * math.pi * epsilon_0)
add(
    "efd-01",
    "Một điện tích điểm q = 4.10⁻⁸ C đặt trong không khí. Lấy k = 9.10⁹ N.m²/C². Tính cường độ điện trường tại điểm M cách điện tích 3 cm.",
    "electricField",
    [
        q("q1", 4e-8, "C", "q = 4.10⁻⁸ C"),
        q("k", 9e9, "N*m^2/C^2", "k = 9.10⁹ N.m²/C²"),
        q("xP", 3, "cm", "cách điện tích 3 cm"),
    ],
    {"E": 9e9 * 4e-8 / 0.03**2},
)
add(
    "efd-02",
    "Hai điện tích điểm q₁ = 2 µC và q₂ = −8 µC đặt tại hai điểm A và B trong không khí, cách nhau 30 cm. Tính lực tương tác giữa hai điện tích và cường độ điện trường tại điểm M nằm trên đoạn AB, cách A 10 cm.",
    "electricField",
    [
        q("q1", 2, "uC", "q₁ = 2 µC"),
        q("q2", -8, "uC", "q₂ = −8 µC"),
        q("x2", 30, "cm", "cách nhau 30 cm"),
        q("xP", 10, "cm", "cách A 10 cm"),
    ],
    # M giữa A và B: E1 hướng ra xa q1 (về phía B), E2 hướng về q2 (về phía B) → cộng độ lớn.
    # "M nằm trên đoạn AB" không ghi số: app hỏi y_M (quyết định #89), đáp án tính với y_M = 0.
    {"F12": K_C * 2e-6 * 8e-6 / 0.3**2, "E": K_C * (2e-6 / 0.1**2 + 8e-6 / 0.2**2)},
    missing=["yP"],
)
add(
    "efd-03",
    "Một điện tích điểm Q = 10⁻⁸ C đặt tại điểm O trong không khí. Đặt một điện tích thử q = −2 nC tại điểm M cách O 5 cm. Tính cường độ điện trường tại M và độ lớn lực điện tác dụng lên điện tích thử.",
    "electricField",
    [
        q("n", 1, "1", "Một điện tích điểm"),
        q("q0", -2, "nC", "q = −2 nC"),
        q("xP", 5, "cm", "cách O 5 cm"),
    ],
    # "10⁻⁸" không có hệ số: app không đọc lũy thừa 10 đứng riêng (quyết định #89), nên hỏi q1.
    missing=["q1"],
)
add(
    "efd-04",
    "Hai bản kim loại phẳng song song đặt cách nhau 4 cm, hiệu điện thế giữa hai bản là 200 V. Một hạt bụi mang điện tích 3 nC nằm giữa hai bản. Tính cường độ điện trường giữa hai bản và độ lớn lực điện tác dụng lên hạt bụi.",
    "electricField",
    [
        q("mode", 1, "1", "Hai bản kim loại phẳng song song"),
        q("d", 4, "cm", "cách nhau 4 cm"),
        q("U", 200, "V", "hiệu điện thế giữa hai bản là 200 V"),
        q("q0", 3, "nC", "điện tích 3 nC"),
    ],
    {"E": 200 / 0.04, "F": 3e-9 * 200 / 0.04},
)

add(
    "efd-05",
    "Hai điện tích điểm q₁ = 4.10⁻⁸ C và q₂ = −4.10⁻⁸ C đặt tại A và B trong không khí, AB = 6 cm. Tính cường độ điện trường tại điểm M nằm trên đường thẳng AB, ngoài đoạn AB về phía A và cách A 3 cm.",
    "electricField",
    [
        q("q1", 4e-8, "C", "q₁ = 4.10⁻⁸ C"),
        q("q2", -4e-8, "C", "q₂ = −4.10⁻⁸ C"),
        q("x2", 6, "cm", "AB = 6 cm"),
        # M phía A, ngoài đoạn AB: tọa độ âm (dấu là cách đặt trục, số 3 có trong đề).
        q("xP", -3, "cm", "cách A 3 cm"),
    ],
    # "M nằm trên đường thẳng AB" không ghi số: app hỏi y_M; đáp án tính với y_M = 0.
    # E1 (q1 > 0) hướng ra xa A, tức về phía −x; E2 (q2 < 0) hướng về B, tức +x; |E1| > |E2|.
    {
        "E": K_C * 4e-8 * (1 / 0.03**2 - 1 / 0.09**2),
        "Ex": -K_C * 4e-8 * (1 / 0.03**2 - 1 / 0.09**2),
    },
    missing=["yP"],
)
add(
    "efd-06",
    "Hai điện tích điểm q₁ = q₂ = 2.10⁻⁸ C đặt tại A và B trong không khí, AB = 5 cm. Tính cường độ điện trường tại điểm M cách A 3 cm và cách B 4 cm.",
    "electricField",
    [
        q("q1", 2e-8, "C", "q₁ = q₂ = 2.10⁻⁸ C"),
        q("q2", 2e-8, "C", "q₁ = q₂ = 2.10⁻⁸ C"),
        q("x2", 5, "cm", "AB = 5 cm"),
    ],
    # M không nằm trên đường thẳng AB: tọa độ của M phải tính (1,8 cm; 2,4 cm), AI không được tự
    # tính nên app hỏi người học.
    missing=["xP", "yP"],
)

# --- Dao động cưỡng bức và cộng hưởng (VL11 Bài 6) -------------------------------------
def _forced_amp(m, k, b, F0, W):
    w0 = math.sqrt(k / m)
    g = b / (2 * m)
    return (F0 / m) / math.hypot(w0 * w0 - W * W, 2 * g * W)


add(
    "res-01",
    "Một con lắc lò xo nằm ngang gồm vật nặng 0,5 kg và lò xo có độ cứng 50 N/m, hệ số cản 0,5 kg/s, chịu tác dụng của ngoại lực F = 1cos(8t) (N). Tính biên độ dao động khi đã ổn định.",
    "forcedOscillation",
    [
        q("m", 0.5, "kg", "vật nặng 0,5 kg"),
        q("k", 50, "N/m", "độ cứng 50 N/m"),
        q("b", 0.5, "kg/s", "hệ số cản 0,5 kg/s"),
        q("F0", 1, "N", "F = 1cos(8t) (N)"),
        q("Omega", 8, "rad/s", "F = 1cos(8t) (N)"),
    ],
    {"A": _forced_amp(0.5, 50, 0.5, 1, 8)},
)
add(
    "res-02",
    "Vật khối lượng 200 g gắn vào lò xo có độ cứng 20 N/m, hệ số cản 0,2 kg/s, dao động dưới tác dụng của ngoại lực biên độ 0,5 N, tần số góc 12 rad/s. Tính biên độ dao động ổn định và tần số góc của ngoại lực để xảy ra cộng hưởng.",
    "forcedOscillation",
    [
        q("m", 0.2, "kg", "khối lượng 200 g"),
        q("k", 20, "N/m", "độ cứng 20 N/m"),
        q("b", 0.2, "kg/s", "hệ số cản 0,2 kg/s"),
        q("F0", 0.5, "N", "biên độ 0,5 N"),
        q("Omega", 12, "rad/s", "tần số góc 12 rad/s"),
    ],
    {
        "A": _forced_amp(0.2, 20, 0.2, 0.5, 12),
        "omegaR": math.sqrt(20 / 0.2 - 2 * (0.2 / (2 * 0.2)) ** 2),
    },
)
# --- Định luật II Kepler (mở rộng, ngoài SGK) ------------------------------------------
add(
    "kp-01",
    "Một hành tinh chuyển động quanh Mặt Trời trên quỹ đạo elip có tâm sai 0,2. Tính tỉ số giữa tốc độ của hành tinh ở điểm cận nhật và ở điểm viễn nhật.",
    "keplerOrbit",
    [q("e", 0.2, "1", "tâm sai 0,2")],
    {"speedRatio": (1 + 0.2) / (1 - 0.2)},
)
# --- Ngoài phạm vi ------------------------------------------------------------------
# --- Mạch điện một chiều (VL11 Bài 23–25) ------------------------------------
# layout: 0 = 1 điện trở, 1 = 2 nối tiếp, 3 = 2 song song. Đề không cho r: rInt mặc định 0 (không ghi).
# "dc-01" là đề "ng-01" cũ (trước đây ngoài phạm vi).
add(
    "dc-01",
    "Một mạch điện gồm điện trở 10 Ω mắc vào hai cực của một nguồn điện có hiệu điện thế 12 V. Tính cường độ dòng điện chạy qua điện trở.",
    "dcCircuit",
    [
        q("layout", 0, "1", "gồm điện trở 10 Ω"),
        q("R1", 10, "ohm", "điện trở 10 Ω"),
        q("emf", 12, "V", "hiệu điện thế 12 V"),
    ],
    {"I": 12 / 10},
)
add(
    "dc-02",
    "Một nguồn điện có suất điện động 12 V và điện trở trong 1 Ω được mắc với mạch ngoài gồm hai điện trở R₁ = 3 Ω và R₂ = 8 Ω mắc nối tiếp. Tính cường độ dòng điện trong mạch, hiệu điện thế giữa hai cực của nguồn và hiệu suất của nguồn.",
    "dcCircuit",
    [
        q("layout", 1, "1", "mắc nối tiếp"),
        q("emf", 12, "V", "suất điện động 12 V"),
        q("rInt", 1, "ohm", "điện trở trong 1 Ω"),
        q("R1", 3, "ohm", "R₁ = 3 Ω"),
        q("R2", 8, "ohm", "R₂ = 8 Ω"),
    ],
    {"I": 12 / (3 + 8 + 1), "U": 12 / (3 + 8 + 1) * (3 + 8), "H": (3 + 8) / (3 + 8 + 1)},
)
add(
    "dc-03",
    "Hai điện trở R₁ = 6 Ω và R₂ = 3 Ω mắc song song rồi nối vào nguồn điện có suất điện động 6 V, điện trở trong không đáng kể. Tính cường độ dòng điện qua mạch chính và qua mỗi điện trở.",
    "dcCircuit",
    [
        q("layout", 3, "1", "mắc song song"),
        q("R1", 6, "ohm", "R₁ = 6 Ω"),
        q("R2", 3, "ohm", "R₂ = 3 Ω"),
        q("emf", 6, "V", "suất điện động 6 V"),
        q("rInt", 0, "ohm", "điện trở trong không đáng kể"),
    ],
    {"I": 6 / (6 * 3 / (6 + 3)), "I1": 6 / 6, "I2": 6 / 3},
)
# --- Định luật III Newton (VL10 Bài 16) ---------------------------------------
# mu = 2/3 kg, omega = sqrt(k/mu) = sqrt(300) rad/s; v2' = m1/(m1+m2)*d*omega, v1' = -m2/(m1+m2)*d*omega.
add(
    "n3-01",
    "Hai xe lăn khối lượng 1 kg và 2 kg đứng yên trên mặt phẳng ngang nhẵn, giữa hai xe có một lò xo nhẹ độ cứng 200 N/m bị nén 5 cm. Thả nhẹ cho lò xo bung ra. Tính lực lò xo đẩy mỗi xe lúc vừa thả và vận tốc của mỗi xe sau khi tách khỏi lò xo.",
    "newtonThirdLaw",
    [
        q("m1", 1, "kg", "1 kg"),
        q("m2", 2, "kg", "2 kg"),
        q("k", 200, "N/m", "độ cứng 200 N/m"),
        q("d", 5, "cm", "bị nén 5 cm"),
    ],
    {
        "F0": 200 * 0.05,
        "v1_after": -2 / 3 * 0.05 * math.sqrt(300),
        "v2_after": 1 / 3 * 0.05 * math.sqrt(300),
    },
)
# --- Lực cản của chất lưu (VL10 Bài 19) ----------------------------------------
# Air from the app (ISA, 1.225 kg/m3): v_t = sqrt(2 (m - rho V) g / (rho C_d pi r^2)).
_m, _r, _g, _rho, _cd = 0.01, 0.02, 9.8, 1.225, 0.47
_net = (_m - _rho * 4 / 3 * math.pi * _r**3) * _g
add(
    "lc-01",
    "Một quả cầu khối lượng 10 g, bán kính 2 cm được thả rơi không vận tốc đầu trong không khí từ độ cao 50 m. Hệ số cản của quả cầu là C_d = 0,47. Lấy g = 9,8 m/s². Tính tốc độ giới hạn và thời gian quả cầu rơi tới đất.",
    "fluidFall",
    [
        q("fluid", 0, "1", "trong không khí"),
        q("m", 10, "g", "khối lượng 10 g"),
        q("r", 2, "cm", "bán kính 2 cm"),
        q("H", 50, "m", "độ cao 50 m"),
        q("cd", 0.47, "1", "C_d = 0,47"),
        q("g", 9.8, "m/s^2", "g = 9,8 m/s²"),
    ],
    {"vt": math.sqrt(_net / (0.5 * _rho * _cd * math.pi * _r**2))},
)
# Water at the textbook's 999 kg/m3 (SGK Vật lí 10 KNTT, Bảng 34.2, tr. 131) is the app's "Nước"
# (fluid 1), not a typed-in fluid: the problem's 999 is the default, so nothing is changed silently.
_m, _r, _g, _rho, _cd = 0.02, 0.01, 9.8, 999.0, 0.47
_net = (_m - _rho * 4 / 3 * math.pi * _r**3) * _g
add(
    "lc-03",
    "Thả một quả cầu khối lượng 20 g, bán kính 1 cm vào nước có khối lượng riêng 999 kg/m³, từ mặt nước xuống đáy bể sâu 2 m. Hệ số cản của quả cầu là 0,47. Lấy g = 9,8 m/s². Tính tốc độ giới hạn của quả cầu.",
    "fluidFall",
    [
        q("fluid", 1, "1", "vào nước"),
        q("m", 20, "g", "khối lượng 20 g"),
        q("r", 1, "cm", "bán kính 1 cm"),
        q("H", 2, "m", "sâu 2 m"),
        q("cd", 0.47, "1", "Hệ số cản của quả cầu là 0,47"),
        q("g", 9.8, "m/s^2", "g = 9,8 m/s²"),
    ],
    {"vt": math.sqrt(_net / (0.5 * _rho * _cd * math.pi * _r**2))},
)
# --- Tổng hợp và phân tích lực (VL10 Bài 13) ------------------------------------
add(
    "th-01",
    "Hai lực đồng quy có độ lớn 6 N và 8 N, hợp với nhau một góc 90°. Tìm độ lớn của hợp lực.",
    "forceComposition",
    [
        q("count", 2, "1", "Hai lực"),
        q("F1", 6, "N", "6 N"),
        q("F2", 8, "N", "8 N"),
        q("a2", 90, "deg", "hợp với nhau một góc 90°"),
    ],
    {"R": 10.0},
)
# --- Trọng lực và lực căng (VL10 Bài 17) ------------------------------------------
add(
    "lc-02",
    "Một ngọn đèn khối lượng 2 kg được treo vào trần nhà bằng hai sợi dây, mỗi dây hợp với phương thẳng đứng một góc 30°. Lấy g = 10 m/s². Tính lực căng của mỗi dây.",
    "stringTension",
    [
        q("strings", 2, "1", "hai sợi dây"),
        q("m", 2, "kg", "khối lượng 2 kg"),
        q("a1", 30, "deg", "mỗi dây hợp với phương thẳng đứng một góc 30°"),
        q("a2", 30, "deg", "mỗi dây hợp với phương thẳng đứng một góc 30°"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"T1": 20 / (2 * math.cos(math.pi / 6)), "T2": 20 / (2 * math.cos(math.pi / 6))},
)
# --- Moment lực, cân bằng vật rắn (VL10 Bài 21) ----------------------------------
add(
    "mo-01",
    "Một thanh cứng quay quanh trục nằm ngang đi qua trung điểm. Đặt vật khối lượng 3 kg cách trục 0,4 m ở bên trái. Phải đặt vật khối lượng 2 kg ở bên phải cách trục bao nhiêu để thanh nằm cân bằng? Lấy g = 10 m/s².",
    "torqueBalance",
    [
        q("m1", 3, "kg", "3 kg"),
        q("d1", 0.4, "m", "cách trục 0,4 m"),
        q("m2", 2, "kg", "2 kg"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"d2star": 3 * 0.4 / 2},
    missing=["d2"],
)
# --- Công, công suất, hiệu suất (VL10 Bài 23, 24, 27) -------------------------------
# W_ms = -mu m g cos(theta) s; H = 1 - |W_ms| / (F s).
add(
    "cs-01",
    "Kéo một thùng hàng khối lượng 10 kg lên một mặt phẳng nghiêng góc 30° bằng lực 80 N song song với mặt phẳng nghiêng, kéo được quãng đường 5 m. Hệ số ma sát trượt là 0,2. Lấy g = 10 m/s². Tính công của lực kéo, công của lực ma sát và hiệu suất (coi công có ích gồm cả phần làm tăng động năng của thùng).",
    "workPower",
    [
        q("m", 10, "kg", "khối lượng 10 kg"),
        q("theta", 30, "deg", "góc 30°"),
        q("F", 80, "N", "lực 80 N"),
        q("length", 5, "m", "quãng đường 5 m"),
        q("mu", 0.2, "1", "Hệ số ma sát trượt là 0,2"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {
        "WF": 400.0,
        "Wms": -0.2 * 10 * 10 * math.cos(math.pi / 6) * 5,
        "H": 1 - 0.2 * 10 * 10 * math.cos(math.pi / 6) * 5 / 400,
    },
)
# --- Khối lượng riêng, áp suất chất lỏng (VL10 Bài 34) ---------------------------
add(
    "as-01",
    "Một bể chứa nước sâu 2 m. Biết khối lượng riêng của nước là 1000 kg/m³, áp suất khí quyển là 100 kPa, lấy g = 10 m/s². Tính áp suất do nước gây ra và áp suất toàn phần tại đáy bể.",
    "liquidPressure",
    [
        q("h", 2, "m", "sâu 2 m"),
        q("rho", 1000, "kg/m^3", "khối lượng riêng của nước là 1000 kg/m³"),
        q("pa", 100, "kPa", "áp suất khí quyển là 100 kPa"),
        q("g", 10, "m/s^2", "g = 10 m/s²"),
    ],
    {"pl": 1000 * 10 * 2.0, "p": 100e3 + 1000 * 10 * 2.0},
)
add(
    "ng-02",
    "Một tia sáng truyền từ không khí vào nước với góc tới 45°. Chiết suất của nước là 1,33. Tính góc khúc xạ.",
    "unsupported",
    [],
)

assert len(items) >= 30, len(items)


def write_json(path, data):
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


write_json(OUT, {"version": 1, "items": items})
print(f"wrote {len(items)} golden problems to {OUT}")

# --- Bài tập tự làm (#477) ---------------------------------------------------------------------
# Results above that check the engine but that the problem's text does not ask for: no box for them.
NOT_ASKED = {
    "uniformAcceleration.bd-02": ["x_end_A"],
    "freeFall.rt-02": ["impact_speed"],
    "horizontalProjectile.nn-01": ["impact_speed"],
    "horizontalProjectile.nn-02": ["time_of_flight"],
    "obliqueProjectile.nx-01": ["time_of_flight"],
    "newtonLaws.nt-01": ["normal_force", "friction"],
    "newtonLaws.nt-02": ["normal_force"],
    "inclinedPlane.mpn-02": ["time_end"],
    "hookeSpring.lx-01": ["spring_force"],
    "springPendulum.lx-03": ["omega"],
    "collisions.vc-01": ["momentum"],
    "collisions.vc-03": ["momentum"],
    "collisions.vc-04": ["ke_before"],
    "travellingWave.sg-01": ["T"],
    "standingWave.swv-01": ["nodes"],
    "standingWave.swv-03": ["wavelength"],
    "interference.int-03": ["path_difference", "order"],
}
# Problems a learner cannot solve or run in full here, and why.
NOT_PRACTICE = {
    "electricCurrent.cd-01": "its text does not give the free-electron density of copper",
    "fluidFall.lc-01": "asks for the fall time too, which has no independent result above",
    "travellingWave.sg-02": "the scene refuses its default amplitude for so short a wavelength",
}

# What the text says and the engine test above does not need, but the simulation it opens does.
ALSO_GIVEN = {
    "collisions.vc-04": [{"key": "mu", "value": 0, "unit": "1", "quote": "Bỏ qua ma sát"}],
    "newtonThirdLaw.n3-01": [{"key": "mu", "value": 0, "unit": "1", "quote": "nhẵn"}],
}
# The simulation's positive direction, where an answer's sign depends on it.
DIRECTION = {
    "pulley.rr-01": "Chọn chiều dương là chiều vật 2 kg đi xuống.",
    "inclinedPlane.mpn-01": "Chọn chiều dương dọc theo mặt phẳng nghiêng, hướng lên.",
    "newtonThirdLaw.n3-01": "Chọn chiều dương từ xe 1 kg sang xe 2 kg.",
}

practice = []
for item in items:
    # The ids above repeat ("cd-01" twice); with the topic they do not.
    key = f"{item['topic']}.{item['id']}"
    hidden = NOT_ASKED.pop(key, [])
    assert set(hidden) < set(item["answers"]) or not hidden, key
    if item["topic"] == "unsupported" or item["expectUnsupportedParts"] or item["missing"] or not item["answers"]:
        continue
    if NOT_PRACTICE.pop(key, None):
        continue
    practice.append(
        {
            "id": key,
            "topic": item["topic"],
            "text": " ".join(filter(None, [item["text"], DIRECTION.pop(key, None)])),
            "quantities": item["quantities"] + ALSO_GIVEN.pop(key, []),
            "asks": [a for a in item["answers"] if a not in hidden],
            "review_status": "pending",
        }
    )
unused = (NOT_ASKED, NOT_PRACTICE, ALSO_GIVEN, DIRECTION)
assert not any(unused), unused
assert len({p["id"] for p in practice}) == len(practice)
write_json(
    PRACTICE_OUT,
    {
        "dataset": "practice_physics",
        "version": 1,
        "source": {
            "id": "simlab-golden-physics",
            "citation": "SimLab: đề tự viết theo dạng bài sách giáo khoa Vật lí 10–12, không chép từ sách; kết quả đối chiếu bằng công thức độc lập trong scripts/golden/make_physics_golden.py",
        },
        "generated_by": "scripts/golden/make_physics_golden.py",
        "items": practice,
    },
)
print(f"wrote {len(practice)} practice problems to {PRACTICE_OUT}")
