import {
  CATALOG,
  type Question,
  compose,
  judgeBy,
  judgedSoFar,
} from "@gaia/plan";
import { expect, it } from "vitest";
import { project } from "./project.ts";

/** Laying out a world takes about a second, and many times that on a busy machine. */
const SLOW = 60_000;

const graph = project(
  Array.from({ length: 60 }, (_, i) => `d${i % 4}/f${i}.py`),
);

/** The key that the answer to each question about one thing has. */
function keysOf(about: string): Record<string, string> {
  const keys: Record<string, string> = {};
  const note = (key: string, question: Question): void => {
    if (question.about === about) keys[question.name] = key;
  };
  compose(graph, CATALOG, judgeBy(graph, {}, note));
  return keys;
}

/**
 * People have paid for every answer that is kept under such a key. When this test
 * fails, all of them are lost, and every project pays again. That can be what you
 * want for one question: raise its number in `ASKED_ANEW` (`said.ts`), and only
 * its keys change. Otherwise keep the keys as they are.
 */
it(
  "still finds the answers that were kept under yesterday's keys",
  () => {
    expect(keysOf("file:d1/f1.py")).toMatchObject({
      "stands.plot": "1580776f6b03de",
    });
    expect(keysOf("def:d1/f1.py#d0")).toMatchObject({
      "stands.company": "0675dee215c6ca",
    });
    expect(keysOf("region:d1")).toMatchObject({
      "region.landform": "1e2d6b6a3e64f6",
    });
  },
  SLOW,
);

it(
  "keeps every answer when only the words of a question change",
  () => {
    const { open } = judgedSoFar({ graph, catalog: CATALOG, says: {} });
    const all = open.flatMap(({ questions }) =>
      Object.values(questions).map(({ key }) => key),
    );
    const reworded = {
      blocks: CATALOG.blocks.map((block) => ({
        ...block,
        says: `In other words: ${block.says}`,
      })),
      palettes: CATALOG.palettes.map(({ id, doc }) => ({
        id,
        doc: doc.toUpperCase(),
      })),
    };
    const asked = new Set(all);
    const again: string[] = [];
    const judge = judgeBy(graph, {}, (key, { round, name }) => {
      // The stand-in reads the words, so it may choose other things after the first round.
      if (round === 0 && !asked.has(key)) again.push(name);
    });
    compose(graph, reworded, judge);
    expect(again).toEqual([]);
  },
  SLOW,
);
