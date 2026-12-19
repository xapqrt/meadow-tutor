"""Chemistry Precision Studio:
1. Organic Mechanism & Reagent-Pathway Stepper (bond cleavage, carbocation rearrangement, regioselectivity flips)
2. Inorganic Exceptions-Only Diff (drills ONLY the ~12% of periodic/p-block/d-block anomalies)
"""
from __future__ import annotations

from typing import Any

ORGANIC_PATHWAYS: list[dict[str, Any]] = [
    {
        "id": "org-markovnikov-flip",
        "title": "Propene + HBr: Ionic vs. Peroxide Flip",
        "substrate": "CH₃–CH=CH₂",
        "steps": [
            {
                "reagent": "HBr (no peroxide)",
                "cleavage": "Heterolytic (electrophilic H⁺ attacks first)",
                "intermediate": "2° Carbocation: CH₃–CH⁺–CH₃ (more stable via 6 α-H hyperconjugation)",
                "product": "2-Bromopropane (Markovnikov)",
                "trap": "Always check for 1,2-hydride/methyl shift if a 3° carbocation is adjacent!",
            },
            {
                "reagent": "HBr + ROOR (peroxide)",
                "cleavage": "Homolytic (Br• radical adds first)",
                "intermediate": "2° Carbon radical: CH₃–CH•–CH₂Br",
                "product": "1-Bromopropane (Anti-Markovnikov / Kharasch)",
                "trap": "Peroxide effect works ONLY with HBr — NEVER with HCl or HI (endothermic propagation step).",
            },
        ],
    },
    {
        "id": "org-rearrangement",
        "title": "3-Methylbut-1-ene + HCl: Hydride Shift Trap",
        "substrate": "(CH₃)₂CH–CH=CH₂",
        "steps": [
            {
                "reagent": "H⁺ protonation",
                "cleavage": "π-bond attacks H⁺",
                "intermediate": "2° Carbocation: (CH₃)₂CH–CH⁺–CH₃",
                "product": "Minor (direct attack): 2-chloro-3-methylbutane",
                "trap": "Stopping here is the #1 JEE Organic trap!",
            },
            {
                "reagent": "1,2-Hydride shift → Cl⁻ attack",
                "cleavage": "Adjacent C–H migrates with electron pair",
                "intermediate": "3° Carbocation: (CH₃)₂C⁺–CH₂–CH₃ (8 α-H)",
                "product": "Major: 2-chloro-2-methylbutane",
                "trap": "Oxymercuration–demercuration (Hg(OAc)₂/H₂O, NaBH₄) gives Markovnikov alcohol WITHOUT rearrangement.",
            },
        ],
    },
    {
        "id": "org-elim-flip",
        "title": "2-Bromobutane Elimination: Saytzeff vs. Hofmann",
        "substrate": "CH₃–CH(Br)–CH₂–CH₃",
        "steps": [
            {
                "reagent": "alc. KOH / EtO⁻ (small strong base)",
                "cleavage": "E2 concerted anti-periplanar β-H removal",
                "intermediate": "Transition state resembles more substituted alkene",
                "product": "But-2-ene (Major, Saytzeff — trans > cis)",
                "trap": "Requires anti-periplanar H and Br (180° dihedral).",
            },
            {
                "reagent": "t-BuO⁻ K⁺ (bulky base) or F⁻/NR₃⁺ leaving group",
                "cleavage": "Sterically hindered base grabs less hindered terminal β-H",
                "intermediate": "Carbanion-like transition state at primary carbon",
                "product": "But-1-ene (Major, Hofmann)",
                "trap": "Poor leaving groups (–F, –N⁺Me₃) also flip to Hofmann even with small bases.",
            },
        ],
    },
]

INORGANIC_EXCEPTIONS: list[dict[str, Any]] = [
    {
        "id": "inorg-ie-no",
        "group": "Period 2 Ionization Energy",
        "naive_rule": "IE₁ increases left → right across a period (so O > N)",
        "actual_order": "N > O  (and Be > B)",
        "why": "N has half-filled 2p³ stability; O has paired electrons in one 2p orbital causing inter-electronic repulsion.",
        "question": "Which has the HIGHER first ionization enthalpy (IE₁)?",
        "options": ["Nitrogen (N)", "Oxygen (O)"],
        "correct_index": 0,
    },
    {
        "id": "inorg-bf3-lewis",
        "group": "Boron Halide Lewis Acidity",
        "naive_rule": "More electronegative F should pull electrons hardest → BF₃ strongest Lewis acid",
        "actual_order": "BF₃ < BCl₃ < BBr₃ < BI₃",
        "why": "Strong 2pπ–2pπ back-bonding from F into Boron's empty 2p orbital quenches BF₃'s electron deficiency.",
        "question": "Which boron trihalide is the STRONGEST Lewis acid?",
        "options": ["BF₃", "BCl₃", "BBr₃", "BI₃"],
        "correct_index": 3,
    },
    {
        "id": "inorg-ea-fcl",
        "group": "Halogen Electron Gain Enthalpy",
        "naive_rule": "Top of group has highest attraction → F more negative than Cl",
        "actual_order": "|Δ_eg H|: Cl > F > Br > I  (and S > O)",
        "why": "Tiny compact 2p shell of F (and O) creates strong inter-electronic repulsion against the incoming electron.",
        "question": "Which halogen has the MOST negative electron gain enthalpy?",
        "options": ["Fluorine (F)", "Chlorine (Cl)", "Bromine (Br)"],
        "correct_index": 1,
    },
    {
        "id": "inorg-bp-hydrides",
        "group": "Group 15–17 Hydride Boiling Points",
        "naive_rule": "Boiling point rises monotonically with molar mass",
        "actual_order": "H₂O > H₂Te > H₂Se > H₂S  |  HF > HI > HBr > HCl",
        "why": "Intermolecular H-bonding launches H₂O, HF, and NH₃ way above their heavier congeners.",
        "question": "In Group 17 hydrides, which has the LOWEST boiling point?",
        "options": ["HF", "HCl", "HBr", "HI"],
        "correct_index": 1,
    },
    {
        "id": "inorg-inert-pair",
        "group": "Group 13–15 Oxidation States (Inert Pair)",
        "naive_rule": "Group oxidation state (+3, +4, +5) is always most stable",
        "actual_order": "Tl⁺ > Tl³⁺  |  Pb²⁺ > Pb⁴⁺  |  Bi³⁺ > Bi⁵⁺",
        "why": "Poor shielding by intervening d/f electrons contracts the 6s² pair, making it reluctant to bond (Bi⁵⁺ and Pb⁴⁺ are strong oxidizers).",
        "question": "Which ion is a STRONG oxidizing agent due to the inert-pair effect?",
        "options": ["Pb²⁺", "Pb⁴⁺", "Sn²⁺", "Ge²⁺"],
        "correct_index": 1,
    },
]


def get_organic_pathways() -> list[dict[str, Any]]:
    return ORGANIC_PATHWAYS


def get_inorganic_exceptions() -> list[dict[str, Any]]:
    return INORGANIC_EXCEPTIONS
