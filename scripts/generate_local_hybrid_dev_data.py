"""Deterministically generate the versioned synthetic LOCAL_HYBRID EV-06 fixtures."""

from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "productpulse" / "data"

REFERENCE_PARTS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "zipper_failure": (
        ("the fastener teeth parted while being pulled", "the zipper slider came away from the track", "the front closure jammed before reaching the top", "the zip would not hold both sides together", "the jacket fastening stopped moving midway"),
        ("Customer notes that {p}.", "During ordinary wear, {p}.", "A return inspection found that {p}.", "With no unusual force applied, {p}."),
    ),
    "too_small": (
        ("the torso measurement is below the listed garment dimensions", "the chest panel feels undersized for the stated size", "the sleeves restrict movement because they are short", "the waistband is narrower than the published chart", "the selected size leaves too little room through the shoulders"),
        ("The measured fit indicates {p}.", "For the size shown on the label, {p}.", "The wearer describes how {p}.", "Against the supplied size guide, {p}."),
    ),
    "too_large": (
        ("the body is wider than the size chart describes", "the sleeves extend well past the wrist", "the shoulders hang beyond their intended position", "the waist has excess room even when fastened", "the garment dimensions exceed the listed measurements"),
        ("The measured fit indicates {p}.", "For the size shown on the label, {p}.", "The wearer describes how {p}.", "Against the supplied size guide, {p}."),
    ),
    "fit_discomfort": (
        ("the collar rubs the neck throughout the day", "the garment presses painfully while sitting", "the lining irritates the skin during movement", "the cut causes persistent discomfort when worn", "the fabric binding chafes during a normal walk"),
        ("The wearer reports that {p}.", "After a typical day, {p}.", "In ordinary use, {p}.", "The fit review says that {p}."),
    ),
    "fabric_tear": (
        ("a hole opened across the side panel", "the material split beside the pocket", "a tear formed in the fabric during routine wear", "the seam allowance pulled apart on the sleeve", "the cloth ripped without snagging on anything"),
        ("The garment was used normally and {p}.", "A close inspection showed that {p}.", "The wearer returned it because {p}.", "There was no accident before {p}."),
    ),
    "premature_wear": (
        ("surface fibres formed pills after two gentle washes", "the fabric lost its shape after a few outings", "the elbows became threadbare after brief use", "the textile faded unusually quickly in normal care", "the material deteriorated well before the season ended"),
        ("After only brief ownership, {p}.", "The care label was followed but {p}.", "The wear pattern shows that {p}.", "Compared with expected service life, {p}."),
    ),
    "appearance_defect": (
        ("a discoloured patch is visible on the front", "an unexplained mark remains on the sleeve", "the colour is blotchy across one panel", "a visible blemish was present before first wear", "the printed finish has an irregular faded area"),
        ("In daylight, {p}.", "The item was unworn when {p}.", "The owner points out that {p}.", "On visual inspection, {p}."),
    ),
    "finish_defect": (
        ("loose threads hang from the cuff seam", "the surface coating flakes away at the edge", "stitches are missing along the hem", "the finishing tape has lifted from the inside", "a rough unfinished edge catches against the lining"),
        ("The construction review shows that {p}.", "Before any repair, {p}.", "The garment finish has a fault because {p}.", "A detail check confirmed that {p}."),
    ),
    "packaging_damage": (
        ("the outer carton arrived collapsed on one corner", "the shipping box split open before it was received", "the product carton was crushed in the parcel", "the package seal and side panel were torn", "the protective box was badly dented on arrival"),
        ("At delivery, {p}.", "The item inside was not worn, but {p}.", "The return concerns the parcel because {p}.", "The receiving photo shows that {p}."),
    ),
    "shipping_damage": (
        ("the garment arrived with a broken fastening after transit", "a panel was damaged between dispatch and delivery", "the item was bent during its journey to the customer", "the product was crushed while being transported", "a tear appeared after the parcel was mishandled in transit"),
        ("The delivery report says that {p}.", "Inspection on receipt found that {p}.", "The damage happened before use: {p}.", "The carrier journey left the product in this state: {p}."),
    ),
    "performance_failure": (
        ("rain passes through the fabric advertised as waterproof", "the windproof panel does not block a light breeze", "the insulating layer fails to retain warmth in mild weather", "the claimed water resistance gives way in drizzle", "the garment does not perform its stated weather protection"),
        ("In the advertised conditions, {p}.", "A routine outdoor test showed that {p}.", "The feature description promises protection, yet {p}.", "The owner expected the claim to hold, but {p}."),
    ),
}

NO_DEFECT_REFERENCES = (
    "The garment arrived clean and ready to wear.", "Stitching remains secure after repeated washing.",
    "The closure fastens smoothly every time.", "The size chart matched the fit I received.",
    "The parcel and item were both in excellent condition.", "The material still looks new after regular use.",
    "The fabric keeps me dry in a light shower.", "Nothing was damaged during delivery.",
    "The jacket feels comfortable through a full day.", "The colour is even across every panel.",
    "The hem and cuffs are finished neatly.", "The box protected the coat without any marks.",
    "The garment measurements match the description.", "The zipper travels freely and holds closed.",
    "No faults appeared during my normal use.", "The lining feels smooth against the skin.",
    "The fabric has kept its shape after several wears.", "The package reached me intact and dry.",
    "The advertised weather layer worked as described.", "The seams look consistent and firmly sewn.",
    "The coat is the right length and width for me.", "The surface finish is even with no visible marks.",
    "The returned item has no damage or quality concern.", "The sleeves move comfortably without rubbing.",
    "The product and its carton were undamaged on arrival.", "The size feels right and does not restrict movement.",
    "The fabric remains smooth rather than showing wear.", "The closure stays aligned during normal movement.",
    "The item works as described and has no visible issue.", "The package was neat and the garment was protected.",
)

SINGLE_CASES: dict[str, tuple[str, ...]] = {
    "zipper_failure": (
        "The front fastening separates as soon as I tug the pull tab.", "The slider catches repeatedly and leaves the jacket open.",
        "Its zip track parts halfway up instead of joining together.", "The coat cannot stay closed because the closure slips apart.",
        "The fastening mechanism detached after a handful of wears.", "The teeth on the front closure will not engage anymore.",
        "Every attempt to pull the zip upward ends in a jam.", "The coat opens again because its slider no longer grips.",
        "A light pull made the zipper pull come off in my hand.", "The fastening on this return will not secure the front.",
    ),
    "too_small": (
        "The chest measures less than the size guide promises.", "My shoulders feel squeezed in the size I normally buy.",
        "There is not enough room to bend my arms comfortably.", "The labelled medium wears like a much smaller size.",
        "The sleeves stop above my wrists although they should reach them.", "The waist circumference falls short of the published chart.",
        "I cannot layer anything underneath because the torso is undersized.", "The fit pulls tight whenever I reach forward.",
        "This garment is narrower than its listed measurements.", "The size leaves the shoulders and chest constricted.",
    ),
    "too_large": (
        "The body is much wider than the measurement table indicates.", "The cuffs cover my hands because the sleeves are too long.",
        "There is excess room around the waist even after adjustment.", "The shoulders droop far below where they should sit.",
        "This labelled small hangs on me like an oversized coat.", "Its sleeves and body extend beyond my expected fit.",
        "The garment dimensions are substantially bigger than the chart.", "The waist and chest both have far too much slack.",
        "I ordered my usual size, but this one has an oversized cut.", "The coat hangs loosely despite the smallest available size.",
    ),
    "fit_discomfort": (
        "The neck binding rubs until my skin feels sore.", "I feel pressure from the cut whenever I sit down.",
        "The inner fabric irritates me whenever I move around.", "Wearing this for an hour becomes uncomfortable.",
        "The seams chafe against my arms during a normal walk.", "The collar scratches at my neck throughout the day.",
        "This cut causes pain across my back when I reach.", "The lining keeps rubbing my skin even over a base layer.",
        "I experience discomfort from the garment during everyday use.", "The shape of the coat makes moving around unpleasant.",
    ),
    "fabric_tear": (
        "A hole opened in the side panel without catching on anything.", "The cloth split beside the pocket during routine wear.",
        "The sleeve material ripped after only a few outings.", "A tear appeared in the body fabric after gentle use.",
        "The textile has a split that was not there when new.", "An ordinary movement made the material give way.",
        "The panel has a rip despite no snag or unusual force.", "The fabric is torn through near the lower seam.",
        "The side of the coat split while I was walking normally.", "A section of material separated during light everyday use.",
    ),
    "premature_wear": (
        "The elbows turned threadbare after a few weeks of wear.", "Little fibre balls covered the surface after gentle washing.",
        "The material lost its shape much sooner than expected.", "The colour faded noticeably after very little use.",
        "This fabric looks worn out even though I bought it recently.", "The textile deteriorated before the season was over.",
        "Its surface has started pilling after just two washes.", "The coat's elbows show excessive wear from ordinary use.",
        "The fabric looks aged despite following the care label.", "The material became rough and worn after a short time.",
    ),
    "appearance_defect": (
        "A faded blotch is visible across the front panel.", "There was a dark mark on the sleeve before I wore it.",
        "The colour looks uneven in one section of the garment.", "A noticeable blemish remains on the otherwise clean coat.",
        "The print has a pale patch that should not be there.", "An irregular discoloration runs along the side.",
        "The finish has a visible stain near the collar.", "One panel looks splotchy compared with the rest.",
        "The surface arrived with an obvious mark on it.", "The colour has a patchy area that cannot be cleaned away.",
    ),
    "finish_defect": (
        "Several threads are hanging from the cuff seam.", "The top layer is peeling away from the edge.",
        "There are gaps in the stitches along the lower hem.", "The inner finishing strip has lifted loose.",
        "An unfinished rough edge catches on the lining.", "The stitching around the sleeve is visibly loose.",
        "A coating is flaking from the surface after ordinary wear.", "The hem has missing stitches and an uneven finish.",
        "Loose thread ends are coming out of the jacket seams.", "The fabric trim has detached from the inside edge.",
    ),
    "packaging_damage": (
        "The carton was caved in when the parcel reached me.", "The box had a large tear along one side on arrival.",
        "My order came in packaging that was crushed flat.", "The shipping container split open before delivery.",
        "A corner of the product box was badly dented.", "The outer package arrived torn and compressed.",
        "The parcel's protective carton was ripped through.", "The box was damaged before I opened the shipment.",
        "The package seam had burst and the carton was bent.", "The item box arrived with a crushed lid and split edge.",
    ),
    "shipping_damage": (
        "The item was bent while being carried to my address.", "A panel was damaged on the journey from the warehouse.",
        "The coat arrived with a break caused during transit.", "The product was crushed between dispatch and delivery.",
        "A tear appeared after the parcel was mishandled en route.", "The delivery process left the garment with a damaged section.",
        "There is a dent in the item from its trip through shipping.", "The carrier seems to have damaged the product in transit.",
        "It was in good shape before dispatch but arrived broken.", "The item suffered damage while it was being transported.",
    ),
    "performance_failure": (
        "A light drizzle soaks through the layer sold as rainproof.", "The wind barrier lets a mild breeze pass straight through.",
        "This insulating coat does not hold warmth in cool weather.", "The weatherproof finish failed during an ordinary shower.",
        "The jacket provides none of the rain protection in its listing.", "Water comes through despite the stated resistance rating.",
        "A gentle wind passes through the panel advertised as blocking it.", "The thermal lining fails to keep me warm outside.",
        "The promised weather protection is absent in normal conditions.", "The fabric lets rain through during a brief walk.",
    ),
}

NO_DEFECT_DEVELOPMENT = (
    "The coat feels balanced and comfortable from morning until evening.", "No quality issue appeared after a month of regular wear.",
    "The material and stitching remain in good condition after washing.", "The zipper moves easily and the front stays shut.",
    "My order arrived safely and the garment matches its description.", "Everything about the fit feels right for my usual size.",
    "The fabric blocks light rain exactly as the label says.", "The parcel was intact and the item had no marks.",
    "The sleeves and body sit where the measurement guide said they would.", "The finish is smooth, even, and free of loose threads.",
    "The lining is comfortable and does not rub my skin.", "After several wears the cloth still looks fresh and holds its shape.",
    "The protective box was clean and undamaged when it arrived.", "I have no complaints about this coat's quality or performance.",
    "The surface colour is consistent from collar to hem.", "The fastener works reliably on every use.",
    "The garment feels roomy enough and does not restrict me.", "Its seams are neat and the hem is fully stitched.",
    "The jacket kept the wind out on a cool afternoon.", "The package and product arrived in perfect condition.",
    "There are no visible flaws and the cloth feels sturdy.", "The return is only for preference; the item itself is sound.",
    "The coat performs as described and feels comfortable.", "The size, colour, finish, and material are all as expected.",
    "This garment has been reliable through my normal routine.", "The fabric has not faded or stretched with ordinary care.",
    "The delivery was careful and left no damage to the product.", "I see no fault in the stitching, panels, or closures.",
    "The weather layer worked well throughout a light shower.", "The item is in good condition with no defects to report.",
)

MULTI_CASES = (
    ("zipper_failure", "fabric_tear", "The front fastening splits apart, and a hole has opened in the side cloth."),
    ("too_small", "finish_defect", "The chest is narrower than listed, and loose threads hang from one cuff."),
    ("too_large", "appearance_defect", "The sleeves are much longer than shown, and a pale blotch marks the front."),
    ("fit_discomfort", "premature_wear", "The lining rubs my neck, while the elbows have already gone threadbare."),
    ("packaging_damage", "shipping_damage", "The carton arrived crushed and the coat inside was bent in transit."),
    ("performance_failure", "fabric_tear", "Rain passes through the shell, and the side panel has split during normal use."),
    ("zipper_failure", "finish_defect", "The zip jams halfway up, and several stitches are missing by the hem."),
    ("too_small", "too_large", "The chest feels undersized even though the sleeves hang far past my hands."),
    ("appearance_defect", "finish_defect", "A dark mark covers one panel, and the surface coating is peeling at its edge."),
    ("premature_wear", "fabric_tear", "The textile is pilling badly, and a rip has formed beside the pocket."),
    ("shipping_damage", "packaging_damage", "The item was crushed during delivery and the outer box was split open."),
    ("fit_discomfort", "too_small", "The collar chafes my neck, and the shoulders leave too little room to move."),
    ("performance_failure", "appearance_defect", "The water barrier leaks in drizzle, and the colour is blotchy across the back."),
    ("zipper_failure", "too_large", "The closure will not stay shut, while the body is wider than the size chart."),
    ("fabric_tear", "finish_defect", "The fabric tore near the seam, where loose threads were already visible."),
    ("too_small", "appearance_defect", "The waist is narrower than advertised and an obvious stain is on the front."),
    ("too_large", "premature_wear", "The coat hangs oversized and its elbows look threadbare after brief use."),
    ("fit_discomfort", "finish_defect", "The inner edge rubs my arm and the binding has unfinished rough threads."),
    ("packaging_damage", "appearance_defect", "The box was crushed and the garment inside has a visible colour mark."),
    ("shipping_damage", "fabric_tear", "The delivery left the coat bent, with a torn panel near its lower side."),
    ("performance_failure", "finish_defect", "The rain layer leaks and the sealed seams are coming apart at the shoulder."),
    ("zipper_failure", "appearance_defect", "The fastening detached and a discoloured patch is visible near the chest."),
    ("too_small", "fit_discomfort", "The garment is tight through the torso and the collar keeps chafing my skin."),
    ("too_large", "shipping_damage", "The fit is far too wide, and the parcel journey left a dent in one panel."),
    ("fabric_tear", "premature_wear", "A section of cloth split, while the rest of the material is already worn thin."),
    ("appearance_defect", "packaging_damage", "The package arrived with a crushed corner, and the sleeve has a dark stain."),
    ("finish_defect", "shipping_damage", "The seam finish is loose, and the product was bent before it reached me."),
    ("fit_discomfort", "performance_failure", "The cut irritates my shoulders and the wind passes through the claimed barrier."),
    ("too_small", "fabric_tear", "The chest pulls tight, then a panel split while I moved normally."),
    ("premature_wear", "zipper_failure", "The fabric has pilled after a week and the front zip no longer closes."),
)

UNCERTAIN_CASES = (
    ("negation", "The zipper does not stick and the coat closes without trouble."),
    ("negation", "There is no tear in the fabric; the small line is only a fold."),
    ("negation", "The jacket is not too tight, although the photo makes it look that way."),
    ("negation", "The carton was not crushed and the item was not harmed in transit."),
    ("negation", "It does not leak in rain; I returned it because I changed my mind."),
    ("mixed_positive_negative", "The colour is lovely, but the front fastening slips open."),
    ("mixed_positive_negative", "The fabric feels soft, yet a tear appeared beside the pocket."),
    ("mixed_positive_negative", "The coat is warm, though the advertised rain layer lets water in."),
    ("mixed_positive_negative", "I like the shape, but the sleeves are wider than the chart says."),
    ("mixed_positive_negative", "The package was neat, but the product arrived bent on one side."),
    ("ambiguous", "The jacket feels wrong in a way I cannot describe."),
    ("ambiguous", "Something about the garment seems off, but I am unsure what."),
    ("ambiguous", "It is not what I expected and I cannot say why."),
    ("ambiguous", "The product has a problem, though I have not found any sign of it."),
    ("ambiguous", "The fit or material might be odd; it is hard to tell."),
    ("unsupported", "The garment has an unusual smell after storage."),
    ("unsupported", "The decorative button design is not my style."),
    ("unsupported", "I expected a different shade than the one I selected."),
    ("unsupported", "The coat does not match my personal fashion preference."),
    ("unsupported", "I changed my mind about keeping this item."),
    ("negation", "No quality concern: the seams are not loose and the zipper is not jammed."),
    ("ambiguous", "It might run small or the chart might be inaccurate; I cannot decide."),
    ("unsupported", "The logo placement is not where I would personally put it."),
    ("ambiguous", "The package looked unusual, but I cannot tell if anything is damaged."),
    ("negation", "The colour is not patchy; the shadow in my photo caused that impression."),
    ("unsupported", "I wanted a different style, so this return is not about quality."),
    ("ambiguous", "There may be a mark on the coat, but it could be a lighting effect."),
    ("unsupported", "The buttons are too decorative for my taste, with no problem using them."),
    ("ambiguous", "One measurement looks unusual but I do not know if the garment is defective."),
    ("negation", "The surface has no stain and the package was not damaged."),
)


def build_reference_library() -> dict[str, object]:
    examples: list[dict[str, str]] = []
    for code, (phrases, frames) in REFERENCE_PARTS.items():
        for frame_index, frame in enumerate(frames):
            for phrase_index, phrase in enumerate(phrases):
                examples.append({"issue_code": code, "text": frame.format(p=phrase)})
    examples.extend({"issue_code": "no_defect_non_actionable", "text": text} for text in NO_DEFECT_REFERENCES)
    return {"version": "apparel-reference-library-v2", "taxonomy_version": "Synthetic apparel taxonomy review v1", "examples": examples}


def build_development_set() -> dict[str, object]:
    records: list[dict[str, object]] = []

    def add(source_type: str, index: int, outcome: str, issue_codes: tuple[str, ...], scenario: str, text: str) -> None:
        prefix = "review" if source_type == "REVIEW" else "return"
        records.append({
            "source_type": source_type,
            "source_record_id": f"ev06-{prefix}-{index:03d}",
            "text": text,
            "gold_outcome": outcome,
            "gold_issue_codes": list(issue_codes),
            "scenario": scenario,
        })

    review_counts = {"REVIEW": 0, "RETURN": 0}
    for code, cases in SINGLE_CASES.items():
        for index, text in enumerate(cases):
            source_type = "REVIEW" if index < 5 else "RETURN"
            review_counts[source_type] += 1
            add(source_type, review_counts[source_type], "DEFECT", (code,), "unseen_paraphrase", text)

    for index, text in enumerate(NO_DEFECT_DEVELOPMENT):
        source_type = "REVIEW" if index < 15 else "RETURN"
        review_counts[source_type] += 1
        scenario = "negation_or_mixed_positive" if index in {3, 6, 13, 20, 21, 24} else "non_defect"
        add(source_type, review_counts[source_type], "NO_DEFECT", (), scenario, text)

    for index, (first, second, text) in enumerate(MULTI_CASES):
        source_type = "REVIEW" if index < 15 else "RETURN"
        review_counts[source_type] += 1
        add(source_type, review_counts[source_type], "DEFECT", (first, second), "multiple_defects", text)

    for index, (scenario, text) in enumerate(UNCERTAIN_CASES):
        source_type = "REVIEW" if index < 15 else "RETURN"
        review_counts[source_type] += 1
        add(source_type, review_counts[source_type], "UNCERTAIN", (), scenario, text)

    return {
        "version": "local-hybrid-ev06-development-v1",
        "taxonomy_version": "Synthetic apparel taxonomy review v1",
        "partition": "development_only",
        "records": records,
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    outputs = {
        "local_hybrid_reference_library_v2.json": build_reference_library(),
        "local_hybrid_development_set_v1.json": build_development_set(),
    }
    for name, value in outputs.items():
        (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {name}: {len(value.get('examples', value.get('records', [])))} records")


if __name__ == "__main__":
    main()
