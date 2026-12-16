/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { parseSourceLanguage } from "@/core/language/utils";
import { asArray, asRecord, asString, asStrings } from "@/shared/decode";

import type { ChineseSense, YoudaoDictionaryData, YoudaoSummary } from "./types";

export function decodeYoudaoResponse(value: unknown): YoudaoDictionaryData {
  const source = asRecord(value);
  if (!source) throw new Error("Invalid Youdao dictionary response");

  const language = parseSourceLanguage(source.le);
  const data: YoudaoDictionaryData = {
    word: asString(source.input),
    language: language === "auto" ? undefined : language,
    guessedChinese: asRecord(source.meta)?.guessLanguage === "zh",
    isWord: false,
    explanations: [],
    forms: [],
    webEntries: asArray(asRecord(source.web_trans)?.["web-translation"]).flatMap((item) => {
      const entry = asRecord(item);
      const key = asString(entry?.key);
      const translations = asArray(entry?.trans);
      if (key === undefined || !translations.length) return [];
      const values = translations.flatMap((value) => {
        const translation = asString(asRecord(value)?.value);
        return translation === undefined ? [] : [translation];
      });
      return [{ key, values }];
    }),
    modernChineseDict: asArray(asRecord(source.newhh)?.dataList).flatMap((item) => {
      const entry = asRecord(item);
      return entry ? [{ pronunciation: asString(entry.pinyin), senses: decodeSenses(entry.sense) }] : [];
    }),
    baike: decodeSummary(source.baike),
    wikipedia: decodeSummary(source.wikipedia_digest),
  };

  const ec = asRecord(source.ec);
  if (ec) {
    const word = asRecord(asArray(ec.word)[0]);
    data.isWord = word !== undefined;
    data.phonetic = asString(word?.usphone);
    const speech = asString(word?.usspeech);
    data.speechUrl = speech ? `https://dict.youdao.com/dictvoice?audio=${speech}` : undefined;
    data.examTypes = Array.isArray(ec.exam_type) ? asStrings(ec.exam_type).slice(-6) : undefined;
    data.explanations = asArray(word?.trs).flatMap((item) => {
      const explanation = asString(asArray(firstTranslation(item)?.i)[0]);
      return explanation ? [{ text: explanation, note: "" }] : [];
    });
    data.forms = asArray(word?.wfs).flatMap((item) => {
      const form = asRecord(asRecord(item)?.wf);
      const label = asString(form?.name);
      const value = asString(form?.value);
      return label && value ? [{ label, value }] : [];
    });
  }

  // CE replaces the EC definitions and pronunciation, but retains EC audio, exams, and forms.
  const ce = asRecord(source.ce);
  if (ce) {
    const word = asRecord(asArray(ce.word)[0]);
    data.isWord = word !== undefined;
    data.phonetic = asString(word?.phone);
    data.explanations = asArray(word?.trs).flatMap((item) => {
      const translation = firstTranslation(item);
      if (!translation || !Array.isArray(translation.i)) return [];
      const words = translation.i.flatMap((item: unknown) => {
        const word = asString(asRecord(item)?.["#text"]);
        return word === undefined ? [] : [word];
      });
      const pos = asString(translation.pos) ?? "";
      const note = asString(translation["#tran"]) ?? "";
      return [{ text: words.join(" "), note: pos ? `${pos}  ${note}` : note }];
    });
  }

  return data;
}

function decodeSummary(value: unknown): YoudaoSummary | undefined {
  const first = asRecord(asArray(asRecord(value)?.summarys)[0]);
  const summary = asString(first?.summary);
  return summary ? { subject: asString(first?.key) ?? "", text: summary } : undefined;
}

function decodeSenses(value: unknown, depth = 0): ChineseSense[] {
  return asArray(value).flatMap((item) => {
    const sense = asRecord(item);
    if (!sense) return [];
    return [
      {
        category: asString(sense.cat),
        definition: asString(sense.def) ?? (Array.isArray(sense.def) ? asStrings(sense.def) : undefined),
        // The existing protocol formatter removes <self> only at these first two levels.
        examples: asStrings(sense.examples).map((example) =>
          depth < 2 ? example.replace(/<self>|<\/self>/g, "") : example,
        ),
        subsenses: decodeSenses(sense.subsense, depth + 1),
      },
    ];
  });
}

function firstTranslation(value: unknown): Record<string, unknown> | undefined {
  return asRecord(asRecord(asArray(asRecord(value)?.tr)[0])?.l);
}
