---
name: fyp-report
description: "Use when drafting, checking, or planning a Final Year Project (FYP) report for IT at USAS/Universiti Sultan Azlan Shah - Bab 1 Pengenalan, Bab 2 Kajian Literatur, Bab 3 Metodologi, Bab 4 Dapatan dan Perbincangan, Bab 5 Kesimpulan dan Cadangan, or Gantt chart. IT systems only; not multimedia."
---

# FYP Report (IT)

This skill helps write the IT FYP report for this repository. The canonical guide is at `docs/fyp-report-guide.md` (from this skill folder: `../../../docs/fyp-report-guide.md`).

**Stop if the project is multimedia.** This skill is for IT system development projects only.

## First step

**Read `docs/fyp-report-guide.md` before writing.** Do not rely on this summary alone. The guide contains the required components, outlines, checklists, examples, and rules for every chapter. Also inspect `docs/working-paper/report/senior-exemplar-report.pdf` (if present) to match the faculty's expected structure, numbering, table style, and academic depth without copying any of its content.

## Workflow

1. Identify the requested chapter and the project details.
2. Read the matching guide section (table below).
3. Collect missing input; ask the user. Do not invent.
4. Draft using the chapter outline and required components.
5. Check the chapter checklist and alignment; report gaps.

## Chapter map

| Request | Read |
|---|---|
| Gantt chart | §2 |
| Chapter 1 Introduction | §3 |
| Chapter 2 Literature Review | §4 |
| Chapter 3 Methodology | §5 |
| Chapter 4 Findings and Discussion | §6 |
| Chapter 5 Conclusion and Recommendations | §7 |
| Structure conflicts | §1.4 and §2.7 |
| Agent instructions | §10 |

## Non-negotiable rules

- **IT only.** Do not include multimedia content.
- **Never invent** references, data, results, dates, or names.
- **Strict source & research paper verification (Zero Hallucination):**
  - Every research paper, journal article, conference paper, or technical source cited in Chapters 1, 2, or 3 **must be legitimate, real, and accessible** (verified via DOI, IEEE Xplore, ACM DL, Springer, ScienceDirect, Google Scholar, or official standards such as NIST/MITRE/RFC).
  - **Never** fabricate or guess author names, years, titles, venues, DOIs, or URLs from memory.
  - **Always recheck the primary source** (verify the live URL/DOI and read the abstract/text) before citing, to confirm both the bibliographic metadata and that every claim, metric, or finding attributed to the paper is factually true in that source.
  - If a source cannot be accessed or verified, **do not cite it**; mark it with `[NEED VERIFIED SOURCE: ...]` (or `[PERLU SUMBER SAHIH: ...]`).
- Chapters 1, 2, and 3 need source support; Chapter 4 uses the study's own findings; Chapter 5 adds no new data or references.
- **Structure hierarchy:** faculty report template > video content > Gantt template.
- Chapter 1 must have six aspects: background, problem statement, research questions, objectives, scope, and significance/impact.
- Objectives: minimum 2, recommended 3.
- Chapter 4 is written only after the system is complete.
- Do not copy guide examples (Klinik USAS, 50% of respondents, Web 1-6) as the user's project data.
- Mark gaps: `[NEED DATA: ...]` and `[ASSUMPTION: ...]` (or `[PERLU DATA: ...]` / `[ANDAIAN: ...]` for Malay output).

## Minimum input

Project title, problem, users/scope, objectives, methodology model, previous systems, findings data, system shortcomings, recommendations, and the faculty template/format. Ask if missing.

## Output

- Numbered headings according to the faculty template.
- Tables for functions, comparisons, or findings summaries.
- **Report language:** default to formal Malay with Malay headings unless the user asks for English.
- End with checklist status: passed items, failed items, gaps, and follow-up questions.

## Definition of done

All required components are present, the structure follows the chosen template, the chapter checklist passes, no facts are invented, **every cited research paper is real, accessible, and re-verified against its primary source**, there are no contradictions between chapters, and gaps are reported.

## Reference

- `docs/fyp-report-guide.md` - full guide.
- `docs/working-paper/report/senior-exemplar-report.pdf` - top-scoring senior FYP report exemplar (gitignored local reference). Use it as a **structural, formatting, and academic-tone benchmark** alongside `docs/fyp-report-guide.md`, **never** copy its project data, screenshots, or citations.
- Original videos and template links are in §9 of the guide.
