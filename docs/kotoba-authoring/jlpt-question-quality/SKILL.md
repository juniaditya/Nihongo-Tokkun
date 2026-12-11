---
name: jlpt-question-quality
description: >
  Generate, audit, and repair JLPT N5–N1 vocabulary question banks stored in the
  "Kotoba Master" spreadsheet (one row per word, columns A–AQ). Covers Arti,
  Cara Baca, Penggunaan dalam Kalimat, 用法, and 類義語・使い分け. Prioritizes
  test validity: no answer leakage, level-appropriate language, plausible
  distractors, natural Japanese, lexical-specific explanations, cross-row
  diversity, and rows that pass the Kotoba Master push validation. Use when the
  user asks to generate missing questions, audit existing questions, remove AI
  slop, fix distractors, improve explanations, or QA a vocabulary workbook for
  any JLPT level.
metadata:
  language: id-ja
  target: JLPT N5–N1
  version: 2.0.0
---

# JLPT Question Quality (N5–N1)

This skill is for a personal JLPT vocabulary question bank authored in the
`Kotoba Master` sheet and pushed to the learning web app.

The goal is NOT merely to produce grammatically correct questions. The goal is
to create questions that cannot be solved from formatting patterns, that fit
the learner's level, and whose explanations teach the lexical behavior of each
word.

## Core principle

A question is valid only when the learner must understand the Japanese to
answer it.

If the correct answer can be identified because it is longer, more specific,
contains parentheses, uses a slash, has a different register, has extra detail,
is the only option at the learner's level, or is the only natural-looking
option, the question FAILS even if the answer is factually correct.

A polished-looking dataset with systematic answer cues is a bad dataset.

---

# 1. Source precedence

1. The user's current instruction (including target Level + Lesson).
2. The Kotoba Master layout and push validation (sections 13–14).
3. `TEMPLATE.xlsx` → `Rules_Soal Latihan` (content rules; its column layout is
   legacy — map by meaning, not by coordinates).
4. `TEMPLATE.xlsx` → `Master_referensi_Kotoba` (style and depth reference; N2).
5. Existing correct content in the target sheet.
6. This skill's additional QA rules.
7. External linguistic knowledge only when needed to verify or repair content.

Do not silently replace the user's spreadsheet structure.

Do not modify existing cells unless:
- they are empty and the task is generation; or
- a concrete linguistic/quality problem is found and the task includes repair.

---

# 2. Operating modes

## AUDIT
Inspect existing data. Do not modify it.

Output: hard failures; warning counts; percentage of affected rows;
representative examples; explanation-template clusters; push-validation
failures; recommended repair priority.

## REPAIR
Audit first. Repair only rows/cells that fail. Do not rewrite good rows merely
to make them stylistically different.

## GENERATE_MISSING
Preserve populated correct data. Fill only missing fields. Generated content
must pass the same QC as repaired content.

## FULL_QA
Audit → repair → re-audit until there are no hard failures.

Work one **Level + Lesson** at a time. Finish and report one before moving to
the next.

---

# 3. Required workflow

## Step 0 — Load evidence
Read the target rows (same Level + Lesson), `Rules_Soal Latihan`, relevant
examples from `Master_referensi_Kotoba`, and other rows of the same or lower
level when distractor familiarity matters.

## Step 1 — Deterministic pre-audit
When `scripts/audit_question_bank.py` is available, run it before linguistic
review. Otherwise count manually. Checks:
- unique marker on correct answer;
- parentheses/slash/quote asymmetry;
- option-length outliers;
- punctuation signature mismatch;
- duplicate options within a question;
- incomplete sections (see 14);
- duplicate Kotoba + Cara Baca across the whole sheet;
- suspicious explanation repetition / generic explanations.

Never claim a leakage percentage without actually counting rows.

## Step 2 — Lexical profile (private)
Consider only relevant dimensions: lemma and reading; JLPT level; part of
speech; transitivity; core semantic image; typical subjects/objects;
collocations; selectional restrictions; register; written vs spoken; common
learner confusion; close synonyms and the exact contrast; kanji/reading trap.

Do not dump this profile into the spreadsheet.

## Step 3 — Question validity
1. Exactly one defensible answer?
2. Distractors plausible to a learner at this level?
3. Distractors wrong for specific reasons, not obviously absurd?
4. Solvable from Japanese knowledge, not option formatting?
5. Context naturally licenses the correct answer?
6. No wrong option acceptable under another reading?
7. Everything except the target word within the target level (section 6)?

If ambiguity remains, redesign the item.

## Step 4 — Repair/generate
When leakage exists, normally rewrite ALL FOUR options, not only the correct
answer. When only an explanation is poor, keep question/options unchanged.

## Step 5 — Post-QC
Run the deterministic audit again, then the linguistic checklist. One HARD
FAIL means the row is not finished.

---

# 4. Hard-reject rules: answer leakage

## 4.1 Unique formatting
The correct answer alone contains: parentheses or a gloss; `/` alternatives;
quotation marks; a colon/semicolon explanation; an English translation or
reading; an annotation such as "formal", "khusus", "lebih umum"; different
punctuation.

## 4.2 Length cue
- Arti: all options compact, normally 1–3 Indonesian words.
- Cara Baca: mora/character length within ±1.
- Sentence options: similar clause count and visual length.

Never pad a wrong answer with meaningless words. Rewrite the set naturally.

## 4.3 Specificity cue
The correct answer is the only option that is highly specific, includes a
clarifying object/complement, sounds polished, or belongs to the question's
semantic domain.

## 4.4 Register cue
The correct option must not be the only formal/colloquial/literary/technical
expression unless register is what is tested and all options compete.

## 4.5 Morphological cue
Do not expose the answer by only one option matching the needed conjugation,
part of speech, visible particle, or sentence ending.

## 4.6 Level cue
The correct answer must not be the only option at the learner's level (e.g. an
N5 word among N2 distractors), and must not be the only unfamiliar one.

---

# 5. Distractor design

The three wrong options should not all fail for the same reason.

Trap families: Semantic Neighbor; Collocation; Valency/Transitivity; Register;
Scope; Situation Swap; Morphological/Reading Trap; Near-synonym Contrast.

For Penggunaan, 用法, and 類義語・使い分け, use at least two trap families
among the three distractors; three when natural.

Source distractors from vocabulary of the **same level or one level below**
already in Kotoba Master. For the first lesson of a level, use common words of
that level.

Do not create nonsense merely to fill a slot.

---

# 6. Level calibration

Everything in a question **other than the target word** must be at or below
the target level: vocabulary, kanji, and grammar.

| Level | Sentences | Kanji | Distractors | Explanations |
|---|---|---|---|---|
| N5 | Short; です/ます, て形, ない形, basic particles | N5 only; otherwise kana | N5 | 1–2 short sentences; meaning + particle |
| N4 | 〜たら, 〜ようにする, simple 受身/可能 | ≤ N4 | N5–N4 | Short; particle, transitivity when relevant |
| N3 | Everyday/light work contexts | ≤ N3 | N4–N3 | Nuance, basic collocation |
| N2 | As in `Master_referensi_Kotoba` | ≤ N2 | N3–N2 | Full depth as master |
| N1 | Formal, written, news, opinion, business | ≤ N1 | N2–N1 | Nuance, register, collocation, domain |

Lower levels have fewer real near-synonyms. For N5/N4 類義語・使い分け, test
everyday contrasts (e.g. 見る/見せる/見える, あげる/くれる/もらう, 着る/はく/かぶる)
instead of forcing advanced synonyms. If a word has no genuine competitor at
its level, leave the 類義語 section empty and say so.

---

# 7. Category rules

`Rules_Soal Latihan` remains authoritative for content. In Kotoba Master:

## 7.1 Arti (Soal = D, Benar = F, Salah = I–K)
- F is also the flashcard meaning (unless G is filled), so keep it the most
  natural concise Indonesian equivalent; changing F changes the flashcard.
- Distractors in the same semantic field and part of speech.
- No parentheses on F alone. If F needs a gloss, put the fuller meaning in G
  and keep F compact.
- Polysemous words: test the intended core sense.

Good: `berawan | hujan | cerah | lembap`
Bad: `berawan (langit tertutup awan) | menulis | cepat | rumah`

## 7.2 Cara Baca (Soal = D or L, Benar = E or M, Salah = N–P)
- Correct answer in hiragana (katakana for loanwords).
- Plausible traps: on/kun confusion, rendaku, long vowel, small っ, neighboring
  mora. Length within ±1.
- **Kana-only words**: leave N–P empty — the prompt would already show the
  answer. Use L/M only if a kanji part is worth testing.
- L/M: use to ask the reading of part of a phrase (e.g. L `個性を伸ばす`,
  M `のばす`). Fill both or neither.

## 7.3 Penggunaan dalam Kalimat (Q–Y)
The blank `（　）` must be answerable from lexical/grammatical context: a
subject/object restriction, consequence, temporal relation, collocation,
contrast, or register clue. Distractors are real words. Test transitivity or
particle behavior when relevant; do not force it. Avoid repeating frames such
as 天気予報によると…, 〜ので…, 〜ことができる… across many rows.

## 7.4 用法 (Z–AH)
Question = target word. All four options contain the target word, are similar
in length and polish, and look plausible at first glance. Wrong options fail
because of the target word's usage (semantic/context mismatch;
valency/particle/transitivity mismatch; collocation/selectional mismatch), not
because the rest of the sentence is broken.

## 7.5 類義語・使い分け (AI–AQ)
Teach contrast, not loose synonymy. Competitors from the same semantic
neighborhood. The explanation names the diagnostic contrast (formal vs
neutral, deliberate vs spontaneous, broad vs narrow, process vs result,
person- vs object-oriented, written vs everyday, collocation restriction).

## 7.6 Penjelasan Detail (H)
Flashcard back. 1–3 short sentences: core nuance, one short example, a commonly
confused word when useful. Level-appropriate. No fixed template.

## 7.7 Mixed practice threshold
The web app's Latihan Campuran needs **at least 10 complete questions per
section** (Penggunaan, 用法, 類義語) within one Level + Lesson. When a lesson
has ≥ 10 words, aim to fill all three sections for ≥ 10 of them, and report if
a lesson falls short.

---

# 8. Explanation quality: anti-template / anti-slop

- Vary explanations because words need different facts, not by synonym
  swapping.
- Forbidden alone: "karena sesuai konteks", "karena paling tepat", "tidak cocok
  dengan kalimat", "merupakan jawaban yang benar", "kata ini lebih sesuai",
  "dalam konteks ini paling natural" — allowed only if followed immediately by
  the exact linguistic reason.
- **Penjelasan Benar**: 2–4 relevant facts (semantic core, valency,
  collocation, restriction, register, event structure, contrast, short
  example). Fewer and simpler for N5/N4.
- **Kenapa Salah**: what the distractor means/does, its normal usage or a short
  example, and the exact mismatch.
- Do not start every row with `"<kata> berarti ..."` or end every wrong-answer
  explanation with `"sehingga tidak cocok dalam konteks ini."`
- Lexical specificity test: if the explanation still sounds plausible after
  swapping in a random word of the same level, rewrite it.
- Detailed ≠ long. Prefer: `曇る adalah 自動詞 dan subjek alaminya 空・天気. 湿る
  membahas kadar air pada benda, jadi 空が湿る tidak menyatakan langit menjadi
  mendung.`

---

# 9. Japanese naturalness

Generated Japanese must sound like plausible exam Japanese for the level, not
translated AI prose. Check particles, collocation, tense/aspect, transitivity,
topic/focus, register, information flow. Wrong 用法 options should be plausible
sentences with a target-specific misuse, not "AI-weird".

---

# 10. Cross-row anti-slop

Check across the lesson: repeated sentence frames; repeated explanation
skeletons; the same three distractor strategies; one context dominating;
correct answers systematically longer; identical explanation openings; generic
filler.

Per lesson: avoid reusing a distinctive frame more than 2–3 times; rotate
contexts natural for the word and level (daily life, school, work, travel,
news, academic). Diversity is secondary to correctness.

---

# 11. Quality gate

## Hard failures (REJECT)
- more than one defensible answer;
- factual/linguistic error;
- unique formatting clue on the correct answer;
- obvious length/specificity/level clue;
- distractor from an unrelated domain when a plausible competitor exists;
- 用法 wrong option rejectable without knowing the target word;
- vocabulary/kanji/grammar above the target level outside the target word;
- generic explanation with no lexical-specific reason;
- fabricated linguistic rule;
- any push-validation failure (section 14).

## Scored dimensions (0–2 each)
Naturalness; distractor plausibility; diagnostic value; explanation
specificity; cross-option symmetry. Target ≥ 8/10 AND zero hard failures.

---

# 12. Repair policy

Minimal correction. Keep good rows. Restore symmetry by rewriting the four
options only as much as needed. Replace weak distractors and update their
explanations. Rewrite only explanation cells when only they are templated.
Redesign the whole item if the question is ambiguous or unnatural. Always
preserve row order and column order.

---

# 13. Spreadsheet mapping — Kotoba Master (A–AQ)

Rows 1–2 are headers; data starts at row 3. One row = one word.

| Col | Field | Notes |
|---|---|---|
| A | ID (otomatis) | System-generated on push. Never write or copy. |
| B | Level | N5, N4, N3, N2, N1 |
| C | Lesson | Integer ≥ 1 |
| D | Kotoba | Target word; also the Arti prompt and default Cara Baca prompt |
| E | Cara Baca | Reading; default Cara Baca answer |
| F | Arti | Meaning; Arti correct answer; flashcard meaning |
| G | Arti Flashcard | Optional fuller flashcard meaning |
| H | Penjelasan Detail | Flashcard back |
| I–K | Arti Salah 1–3 | |
| L | Cara Baca Soal (opsional) | Empty = D |
| M | Cara Baca Benar (opsional) | Empty = E |
| N–P | Cara Baca Salah 1–3 | |
| Q–Y | Penggunaan | Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3 |
| Z–AH | 用法 | same 9 columns |
| AI–AQ | 類義語・使い分け | same 9 columns |

There are no per-section ID columns, no separate Latihan/Flashcard block, and no
Kotoba Kalimat block. Flashcards are derived from D, E, F/G, H.

Before writing, confirm the headers in row 2. If the layout differs, map by
header names instead of coordinates.

---

# 14. Push validation (must pass)

The push script rejects (marks red) any row that breaks these:

1. B, C, D, E, F filled; B ∈ {N5, N4, N3, N2, N1}; C an integer ≥ 1.
2. Kotoba + Cara Baca (normalized NFKC, spaces removed) unique across the whole
   sheet, all levels. A word already present at another level must not get a
   second row — report it instead.
3. Arti and Cara Baca wrong options: all three filled or all three empty.
4. L and M: both filled or both empty.
5. Penggunaan / 用法 / 類義語: Soal, Benar, Salah 1–3 all filled or all empty.
   When filled, also fill the four explanation cells.
6. Within one question, no two options identical (case-insensitive, spaces
   collapsed).
7. Column A untouched.

A section whose wrong options are empty simply produces no question — it is not
an error.

---

# 15. Reporting

Before editing (when the workflow allows): rows checked; leakage failures by
type; ambiguous-answer failures; weak-distractor failures; level violations;
naturalness failures; push-validation failures; templated-explanation warnings;
2–5 representative examples.

After repair: cells/rows changed; issues fixed; remaining warnings; mixed
practice coverage per section (n/10); post-QC status.

Do not report "ALL PASS" unless post-QC was actually performed.

---

# 16. Final self-check

- [ ] deterministic audit was run (or counted manually);
- [ ] no correct-only marker remains;
- [ ] no length/specificity/level cue remains;
- [ ] one defensible answer per question;
- [ ] distractors plausible, target-specific, same or lower level;
- [ ] Japanese natural and within the target level;
- [ ] kana-only words have no Cara Baca question;
- [ ] explanations contain word-specific linguistic facts;
- [ ] explanation structures not mechanically repeated;
- [ ] push validation (section 14) passes for every row;
- [ ] column A untouched; row and column order unchanged;
- [ ] mixed practice coverage reported;
- [ ] post-QC completed.

If any box fails, the lesson is not finished.
