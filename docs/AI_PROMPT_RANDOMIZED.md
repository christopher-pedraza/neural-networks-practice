# Prompt: generate randomized questions (`code_choice` and `generated_calc`)

Two question types look different every time they are shown:

- **`code_choice` ("Pick the line")** - a code snippet with `<<SLOT:id>>` markers; the learner picks each
  missing line from a list. Every showing offers ONE random accepted answer plus random distractors from a
  pool, shuffled.
- **`generated_calc` ("Randomized calculation")** - a calculation whose numbers are drawn at random from
  declared ranges and whose answers are computed by formulas, so the same question can be practised with
  different values (the learner can press "New numbers").

Use this prompt when an AI agent with access to the repository (Claude Code, Codex, ...) should write such
questions. Give the agent everything below the line and fill in the **Scope** line. Reference material:
[`schema/question.schema.json`](../schema/question.schema.json) (authoritative field definitions - read the
`slots`, `variables`, `constraints` and `parts` descriptions) and the working examples in
`public/data/questions/archived/examples_randomized.jsonl`.

---

You are writing practice questions for the study app in this repository (a *Neural Network Design and
Training* course). Work autonomously and finish the whole scope.

## Scope
<!-- Replace with what to write, e.g.:
     "code_choice questions from the notebooks behind public/data/questions/pa3_notebook.jsonl, 2-3 slots each, about 15 questions"
     "generated_calc versions of the fixed-number questions in public/data/questions/archived/extra_calculation.jsonl and extra_param_count.jsonl"
     "10 generated_calc questions on convolution/pooling output sizes and parameter counts, 10 on loss/gradient arithmetic" -->
Write: **<what and how many>**

## Output
- Append to (or create) `public/data/questions/<name>.jsonl`: one complete JSON object per line, no prose,
  no fences, no trailing commas. Use a file per topic, for example `randomized_conv.jsonl`.
  If you create a new file, list it in `public/data/manifest.json` -> `questionFiles`.
- `category`: use one string per theme and the same string for every question of that theme. Categories
  starting with `Extra` are grouped under "Extra practice" in the sidebar; otherwise follow the existing
  naming (see `jq -r .category public/data/questions/*.jsonl | sort -u`).
- `id`: unique across ALL files, `[a-z0-9_.-]`, e.g. `rand-conv-size-01`, `pick-train-step-02`.
- Common fields for both types: `id`, `type`, `category`, `title` (does not give the answer away),
  `difficulty` (`easy`|`medium`|`hard`), `tags` (1-4), optional `source` (`{"script": ..., "item": ...}`),
  optional `slides` (`[{"deck": "C06_ConvolutionalLayers", "page": 12}]`, printed slide number) and
  `related_reference` (names that exist in `public/data/pytorch_reference.json`).
- After writing: `npm run validate` (fix every problem it names), then `npm test` and `npm run build`.
  Do not edit the schema, the validator or the app code, and do not touch other question files.

## Type 1: `code_choice`
Fields: `description`, `code`, `hints` (1-3, vague -> specific), `slots`, optional `explanation`.

- `code` is Python with `<<SLOT:id>>` markers (one per slot, each id used once). A marker normally sits alone
  on its line; its position supplies the indentation, so options never start with whitespace. A marker may
  also replace part of a line (`loss = <<SLOT:crit>>(pred, y)`) when every option is a single-line expression.
- `description`: 1-3 sentences saying what the *correct* snippet does overall. It must not leak any answer.
- Each slot: `id`, `answers`, `distractors`, and optionally `label`, `show`, `explanation`.
  - `answers`: **every** line that is correct in context (equivalent spellings: `x.flatten(1)`,
    `x.view(x.size(0), -1)`, ...). One of them is shown per showing, chosen at random, so each must be
    equally correct and must not hint at which is "the" answer. Aim for 1-4. A single answer is fine when
    only one spelling is idiomatic.
  - `distractors`: the pool of **wrong** lines, **6-10 each** (never fewer than 3). The app shows
    `show - 1` of them per showing (`show` defaults to 4), so a big pool is what makes the question differ
    each time. Good distractors are typical mistakes or near misses: wrong method/argument, right call in
    the wrong place, a call from the wrong object (`loss.step()`), a missing `dim`/`keepdim`, off-by-one,
    an inverted condition, a sibling API that does something else. Every distractor must be **unambiguously
    wrong in this exact context** - if it would also work (or is merely stylistically different), it is not
    a distractor, it belongs in `answers`. Never include a line equivalent to an accepted answer.
  - each distractor is `{"text": "...", "why": "..."}`. `why` states the specific reason it is wrong *here*
    (the error it raises, or what it does instead). Never refer to other options ("unlike option B"):
    options are shuffled.
  - `label`: 3-8 words on what the line must do (`"clear the old gradients"`). Shown next to the options;
    must not contain the answer. Recommended whenever a snippet has more than one slot.
  - `show`: 2-6. Use 4 normally, 5-6 when you have a lot of strong distractors. Must be <= 1 + number of
    distractors.
  - `explanation`: why the correct line is right (shown next to it after checking).
- Use 1-4 slots per question. Several slots must be independent enough that picking one does not give
  away another (the options of different slots are drawn independently).
- Multi-line options are allowed (`\n` inside the string, relative indentation kept) but then the marker
  must be alone on its line.
- Draw the snippets from the course's own code (the notebooks/scripts under `source_files/` and the
  existing programming questions), keep them short (5-20 lines), and re-check that the full snippet with
  the answer filled in actually runs/is correct.

## Type 2: `generated_calc`
Fields: `prompt`, `variables`, `parts`, `explanation`, optional `constraints`, `code`, `hints`.

- `variables`: the numbers that change. Each entry is exactly one of
  `{"choices": [..]}` (pick one value), `{"min": a, "max": b, "step": s}` (`step` defaults to 1; values are
  `min, min+step, ...` up to `max`) or `{"formula": "..."}` (derived from variables declared **before** it).
  Variable names: letters, digits, `_`, starting with a letter or `_`; not `pi`, `e` or a function name.
- `constraints`: formulas that must all be non-zero (true) for a draw to be accepted, otherwise
  everything is re-drawn. Use them to keep the numbers sensible and the answers integral
  (`"(H + 2*p - k) % s == 0"`, `"k <= H + 2*p"`, `"out > 0"`). They must be satisfiable by a reasonable
  fraction of draws (the validator tries 200 draws and fails after 2000 rejected tries per draw).
- **Formula language** (variables, constraints, `parts[].formula` and `{{ }}`): numbers, variables,
  `+ - * / % ^` (`**` is also a power), parentheses, comparisons `< <= > >= == !=` and `&& || !` (they give
  1 or 0), constants `pi` `e`, functions `floor ceil round trunc abs sign sqrt exp ln log log2 log10`
  (`log` is the natural log), `pow(a,b)`, `min(a,b,...)`, `max(a,b,...)`. Nothing else - no `if`, no
  strings, no user-defined functions. Division by zero or a non-finite result is an error.
- `{{ expr }}` placeholders can be used in `prompt`, `code`, `hints`, `explanation` and in the `label`/`unit`
  of parts. `expr` is any formula: `{{H}}`, `{{H*2}}`, `{{floor((H+2*p-k)/s)+1}}`. `{{x:3}}` prints x with 3
  decimals. Without `:N` integers print plainly and other numbers with up to 10 significant digits. A
  negative value prints as `-3` (write `({{b}})` in prose if you need parentheses). In LaTeX, a literal
  double brace must be written with a space (`{ {x} }`) or it is read as a placeholder.
- `parts`: one per answer box, `{"id", "label", "formula", "tolerance"?, "unit"?}` (up to 6; `label` is
  required when there are several parts). `formula` yields the correct value for the drawn numbers.
  Counts and shapes are exact (no `tolerance`). Any part that can be non-integer **needs** a `tolerance`
  (absolute, e.g. `0.005` for "two decimals"); round inside the formula if you want, e.g.
  `round(x*100)/100`. `param_count` is not available here: use `generated_calc` for parameter counts too.
- `explanation` (required, >= 30 characters): the **worked calculation with the drawn numbers**, written
  with placeholders, e.g. `"floor(({{H}} + 2·{{p}} − {{k}})/{{s}}) + 1 = {{floor((H+2*p-k)/s)+1}}."`. It
  must be correct for *every* draw, so avoid wording that only holds for some values.
- `prompt`: write it so that it is well-posed for every draw (units, rounding rule, "floor rounding").
  Give the formula to apply when the course expects the learner to know it only loosely, but do not give the
  numeric answer away. The learner may type an expression (`3*12*12+1`), so nothing needs to be simplified.
- Every declared variable must be used; at least one part's answer must change with the draw. The
  validator checks this and also instantiates 200 draws to make sure every formula/placeholder evaluates and
  the text renders (including LaTeX) for each of them.
- Typical topics: convolution/pooling/transposed-convolution output sizes, receptive fields, parameter and
  FLOP-style counts for Linear/Conv/BatchNorm/Embedding/RNN layers, tensor shapes after reshape/broadcast,
  loss values (MSE, cross-entropy, binary cross-entropy with given probabilities), softmax/normalisation
  arithmetic, one gradient-descent / momentum / Adam step, learning-rate schedules, batch/epoch/iteration
  counts, train/val/test splits.
- When converting a fixed-number question, keep the same logic and wording, replace the numbers by
  variables whose original values are among the possible draws, and verify that the formula reproduces the
  original answer for those values.

## Quality checklist (check each before finishing)
1. `npm run validate` prints `data OK`, `npm test` and `npm run build` pass.
2. Spot-check at least three draws per `generated_calc` by hand (or with `node -e`, importing
   `src/lib/generate.ts`: `instantiateCalc(q, seed)`) and read the rendered prompt, answers and explanation.
3. No `code_choice` distractor could be defended as correct; no accepted answer is wrong in context.
4. Distractor `why` texts and explanations are specific, accurate, and never mention other options.
5. LaTeX only inside `$...$` / `$$...$$`, with every backslash doubled in the JSON (`\\times`, `\\frac`).

## Final report
Counts per file and per type, anything you were unsure about (with the question id), and the output of
`npm run validate`.
