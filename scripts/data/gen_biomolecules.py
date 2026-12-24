"""Generate data/biomolecules.json: one 3D structure per group of "Các phân tử sinh học" (SH10 KNTT
Bài 5, #255): a monosaccharide, a fatty acid and glycerol, an amino acid and a nucleotide.

Each molecule is a PubChem compound (CID recorded): its isomeric SMILES below were copied from
PubChem's PUG REST service (`/compound/cid/<CID>/property/Title,IsomericSMILES,MolecularFormula`)
on 15/11/2026. The 3D structure is made by the same RDKit pipeline as the chemistry library
(`build` of scripts/data/gen_molecules.py: ETKDG v3 embedding, then MMFF94): one gas-phase
conformer, not a crystal or solution structure. The script checks that RDKit's formula is
PubChem's, and with `--check` it asks PubChem again and stops if a SMILES or formula changed.

Which molecule stands for which group follows SGK Sinh học 10 KNTT, Bài 5: glucose (đường đơn,
H 5.1, tr. 29), palmitic acid (the C16 saturated fatty acid drawn in H 5.4a, tr. 31) and glycerol
(H 5.4c), an amino acid (H 5.7, tr. 34; L-alanine, whose R group is CH3) and a DNA nucleotide
(H 5.10b, tr. 37; dAMP: phosphate, deoxyribose and adenine). review_status "pending"
(docs/DATA_REVIEW.md, SH10-BIOMOL-*).

A saturated fatty acid is drawn stretched out (SGK H 5.4a: the straight zigzag; a bend stands for a
double bond), but the embedding gives any gauche conformer. `straighten` therefore turns the C–C
bonds of palmitic acid's chain until every C–C–C–C torsion is 180° (anti); bond lengths and
angles stay MMFF94's.

    python scripts/data/gen_biomolecules.py [--check]   (needs rdkit, numpy, mendeleev)
    python scripts/data/gen_biomolecules.py --repose    (numpy only: redoes the steps after RDKit,
                                                         `straighten` and the axes, on the file)
"""
import json
import pathlib
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import numpy as np  # noqa: E402

try:
    import rdkit  # noqa: E402
    from gen_molecules import build  # noqa: E402  (the chemistry library's RDKit pipeline)
    from rdkit import Chem  # noqa: E402
except ModuleNotFoundError:
    if "--repose" not in sys.argv:
        raise

OUT = pathlib.Path(__file__).resolve().parents[2] / "data" / "biomolecules.json"
PUG = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/{}/property/Title,IsomericSMILES,MolecularFormula/JSON"

# id, group, Vietnamese name, English name, CID, PubChem title, isomeric SMILES, PubChem formula
MOLECULES = [
    ("glucose", "carbohydrate", "Glucose (β-D-glucose, dạng vòng)", "β-D-Glucose (ring form)", 64689,
     "Beta-D-Glucose", "C([C@@H]1[C@H]([C@@H]([C@H]([C@@H](O1)O)O)O)O)O", "C6H12O6"),
    ("palmitic", "lipid", "Acid palmitic: acid béo bão hòa (acid béo no)", "Palmitic acid: a saturated fatty acid", 985,
     "Palmitic Acid", "CCCCCCCCCCCCCCCC(=O)O", "C16H32O2"),
    ("glycerol", "lipid", "Glycerol", "Glycerol", 753,
     "Glycerol", "C(C(CO)O)O", "C3H8O3"),
    ("alanine", "protein", "Alanine (L-alanine)", "Alanine (L-alanine)", 5950,
     "L-Alanine", "C[C@@H](C(=O)O)N", "C3H7NO2"),
    ("damp", "nucleicAcid", "Nucleotide dAMP (deoxyadenosine monophosphate)", "Nucleotide dAMP (deoxyadenosine monophosphate)", 12599,
     "dAMP", "C1[C@@H]([C@H](O[C@H]1N2C=NC3=C(N=CN=C32)N)COP(=O)(O)O)O", "C10H14N5O6P"),
]
# Parts of a monomer as the textbook's figures name them (H 5.7: nhóm amino, nhóm carboxyl, nhóm R
# around the central carbon; H 5.10b: phosphate, đường 5 carbon, base; H 5.4: the fatty acid's
# carboxyl group and hydrocarbon chain, glycerol's three OH groups). Found with SMARTS patterns
# (never by hand); each part takes the H atoms bonded to its atoms; None = every atom left over.
# The parts of one molecule share no atom and cover all of them (checked below).
PARTS = {
    "alanine": [("amino", "[NX3;H2]"), ("carboxyl", "[CX3](=O)[OX2H1]"),
                ("alphaC", "[CX4;H1;$(C[NX3])]"), ("rGroup", None)],
    "damp": [("phosphate", "P(=O)(O)(O)O"), ("base", "[nX3]1cnc2c(N)ncnc12"), ("sugar", None)],
    "palmitic": [("carboxyl", "[CX3](=O)[OX2H1]"), ("chain", None)],
    "glycerol": [("hydroxyl", "[OX2H1]"), ("backbone", None)],
}

# Carbon chains drawn fully stretched (atom indices along the chain, SMILES order).
STRAIGHT = {"palmitic": list(range(16))}
STRAIGHT_NOTE = "; mạch carbon của acid palmitic được duỗi thẳng (mọi góc xoắn C–C–C–C = 180°)"

# Formulas as the textbook writes them (same atoms as the Hill formula; a test checks it).
DISPLAY_FORMULA = {"glucose": "C6H12O6", "palmitic": "C15H31COOH", "glycerol": "C3H5(OH)3",
                   "alanine": "CH3CH(NH2)COOH", "damp": "C10H14N5O6P"}


def check_pubchem() -> None:
    for mid, *_rest, cid, title, smiles, formula in MOLECULES:
        with urllib.request.urlopen(PUG.format(cid), timeout=30) as r:
            p = json.load(r)["PropertyTable"]["Properties"][0]
        got = (p["Title"], p.get("IsomericSMILES") or p.get("SMILES"), p["MolecularFormula"])
        assert got == (title, smiles, formula), f"{mid}: PubChem now says {got}"
    print("PubChem: titles, SMILES and formulas unchanged")


def parts_of(mid: str, smiles: str) -> list:
    """Atom indices of each named part, in build()'s atom order (SMILES order, then added H)."""
    mol = Chem.AddHs(Chem.MolFromSmiles(smiles))
    taken: set = set()
    out = []
    for pid, smarts in PARTS.get(mid, []):
        if smarts is None:
            atoms = set(range(mol.GetNumAtoms())) - taken
        else:
            heavy = {i for m in mol.GetSubstructMatches(Chem.MolFromSmarts(smarts)) for i in m}
            assert heavy, f"{mid}: no match for {pid}"
            atoms = heavy | {n.GetIdx() for i in heavy for n in mol.GetAtomWithIdx(i).GetNeighbors()
                             if n.GetSymbol() == "H"}
        assert not atoms & taken, f"{mid}: {pid} overlaps another part"
        taken |= atoms
        out.append({"id": pid, "atoms": sorted(atoms)})
    assert not PARTS.get(mid) or taken == set(range(mol.GetNumAtoms())), f"{mid}: parts miss atoms"
    return out


def torsion(a, b, c, d) -> float:
    """Signed dihedral angle a–b–c–d (rad)."""
    u, v, w = b - a, c - b, d - c
    n1, n2 = np.cross(u, v), np.cross(v, w)
    return float(np.arctan2(np.dot(np.cross(n1, n2), v / np.linalg.norm(v)), np.dot(n1, n2)))


def straighten(atoms: list, bonds: list, chain: list) -> None:
    """Turns the chain's C–C bonds until every C–C–C–C torsion is 180° (rigid halves: bond
    lengths and angles unchanged)."""
    xyz = np.array([a["xyz"] for a in atoms])
    near: dict = {}
    for b in bonds:
        near.setdefault(b["a"], set()).add(b["b"])
        near.setdefault(b["b"], set()).add(b["a"])
    for i, j, k, m in zip(chain, chain[1:], chain[2:], chain[3:]):
        side, todo = {k}, [k]  # everything beyond the bond j–k
        while todo:
            for n in near[todo.pop()] - side - {j}:
                side.add(n)
                todo.append(n)
        turn = np.pi - torsion(xyz[i], xyz[j], xyz[k], xyz[m])
        ax = (xyz[k] - xyz[j]) / np.linalg.norm(xyz[k] - xyz[j])
        idx = sorted(side)
        v = xyz[idx] - xyz[k]
        xyz[idx] = xyz[k] + (v * np.cos(turn) + np.cross(ax, v) * np.sin(turn)
                             + np.outer(v @ ax, ax) * (1 - np.cos(turn)))
        assert abs(abs(torsion(xyz[i], xyz[j], xyz[k], xyz[m])) - np.pi) < 1e-6
    for a, p in zip(atoms, xyz):
        a["xyz"] = [float(v) for v in p]


def principal_axes(atoms: list) -> None:
    """Rotates the (centred) conformer so its longest axis lies along x and its thinnest along z:
    a proper rotation (determinant +1, so no mirror image: chirality is kept), bonds unchanged."""
    xyz = np.array([a["xyz"] for a in atoms])
    _, _, vt = np.linalg.svd(xyz - xyz.mean(axis=0), full_matrices=False)
    if np.linalg.det(vt) < 0:
        vt[2] = -vt[2]
    for a, p in zip(atoms, (xyz - xyz.mean(axis=0)) @ vt.T):
        a["xyz"] = [round(float(v), 4) for v in p]


def pose(mid: str, data: dict) -> None:
    if mid in STRAIGHT:
        straighten(data["atoms"], data["bonds"], STRAIGHT[mid])
    principal_axes(data["atoms"])


def repose() -> None:
    """The steps after RDKit, on the file it wrote (no RDKit needed)."""
    out = json.loads(OUT.read_text(encoding="utf-8"))
    for it in out["items"]:
        if it["id"] in STRAIGHT:
            pose(it["id"], it)
    if STRAIGHT_NOTE not in out["source"]["citation"]:
        out["source"]["citation"] += STRAIGHT_NOTE
    write(out)


def write(out: dict) -> None:
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {len(out['items'])} molecules")


def main() -> None:
    if "--repose" in sys.argv:
        repose()
        return
    if "--check" in sys.argv:
        check_pubchem()
    items = []
    for mid, group, vi, en, cid, title, smiles, formula in MOLECULES:
        data = build(mid, smiles)
        assert data["formula"] == formula, f"{mid}: RDKit {data['formula']} != PubChem {formula}"
        data["display_formula"] = DISPLAY_FORMULA[mid]
        pose(mid, data)
        items.append({
            "id": mid,
            "group": group,
            "name": {"vi": vi, "en": en},
            "cid": cid,
            "pubchem_title": title,
            **data,
            "parts": parts_of(mid, smiles),
            "review_status": "pending",
        })
    out = {
        "dataset": "biomolecules",
        "version": 1,
        "source": {
            "id": "pubchem-rdkit",
            "citation": (
                "Cấu trúc hóa học: PubChem (NCBI), mỗi phân tử ghi số CID, SMILES lấy ngày 15/11/2026; "
                f"cấu trúc 3D sinh bằng RDKit {rdkit.__version__} (ETKDG v3 + MMFF94), một cấu dạng ở pha khí"
                + STRAIGHT_NOTE
            ),
            "url": "https://pubchem.ncbi.nlm.nih.gov",
        },
        "generated_by": "scripts/data/gen_biomolecules.py",
        "items": items,
    }
    write(out)


if __name__ == "__main__":
    main()
