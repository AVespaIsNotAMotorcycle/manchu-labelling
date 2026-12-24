import { referenceForms, type ReferenceLetter } from "@manchu-labelling/script";
import { useEffect, useState } from "react";

import { hasActiveAbkaiField, insertAbkai, onActiveAbkaiFieldChange } from "../abkai-input.ts";

const TAB_STORAGE_KEY = "reference-tab";
/** Groups with more letters than this use smaller rows, so that they fit beside the form. */
const LONG_GROUP = 12;

const forms = (letters: string) => letters.split(" ").map(referenceForms);

/**
 * The letter groups. The syllable groups show where a letter changes shape with the vowel after it.
 */
interface Tab {
  id: string;
  name: string;
  letters: ReferenceLetter[];
  /** Shows the form written on its own, as a word. */
  alone?: boolean;
}

const TABS: Tab[] = [
  { id: "vowels", name: "Vowels", letters: forms("a e i o v u ai ei ui oi vi"), alone: true },
  {
    id: "consonants",
    name: "Consonants",
    letters: forms("n ng k g h b p s x t d l m q j y r f w"),
  },
  {
    id: "chinese",
    name: "Chinese transliteration",
    letters: forms("k' g' h' c cy' z zy' r' sy' qy' zh jy' y'"),
  },
  {
    id: "b-syllables",
    name: "B syllables",
    letters: forms("ba be bi bo bu"),
  },
  {
    id: "td-syllables",
    name: "T/D syllables",
    letters: forms("ta te ti to tu tv da de di do du dv"),
  },
  {
    id: "glottal-syllables",
    name: "Glottal syllables",
    letters: forms("ke ku ki ge gu gi he hu hi ka ga ha ko go ho kv gv hv"),
  },
];

function readSavedTab(): string {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_KEY);
    return TABS.some(({ id }) => id === saved) ? (saved as string) : "vowels";
  } catch {
    return "vowels";
  }
}

/** Whether there is an Abkai field for the reference to type into. */
function useTyping(): boolean {
  const [typing, setTyping] = useState(hasActiveAbkaiField);
  useEffect(() => onActiveAbkaiFieldChange(() => setTyping(hasActiveAbkaiField())), []);
  return typing;
}

/**
 * The shapes of each letter, as a column of the page. While an Abkai field is in use, clicking a letter
 * types it.
 */
export function Reference() {
  const [selected, setSelected] = useState(readSavedTab);
  const typing = useTyping();
  const tab = TABS.find(({ id }) => id === selected) ?? (TABS[0] as Tab);

  function select(id: string) {
    setSelected(id);
    try {
      localStorage.setItem(TAB_STORAGE_KEY, id);
    } catch {
      // The group just lasts for this visit if the browser blocks storage.
    }
  }

  return (
    <aside className="column reference" aria-label="Letter reference">
      <div className="reference-head">
        <h2>Letter forms</h2>
        <select aria-label="Letter group" value={tab.id} onChange={(event) => select(event.target.value)}>
          {TABS.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <table className={tab.letters.length > LONG_GROUP ? "letters long" : "letters"}>
        <thead>
          <tr>
            <th scope="col">{typing ? "Type" : "Abkai"}</th>
            {tab.alone && <th scope="col">Alone</th>}
            <th scope="col">Initial</th>
            <th scope="col">Medial</th>
            <th scope="col">Final</th>
          </tr>
        </thead>
        <tbody>
          {tab.letters.map(({ abkai, alone, initial, medial, final }) => (
            <tr key={abkai}>
              <th scope="row">
                {typing ? (
                  <button
                    type="button"
                    className="type-letter"
                    title={`Type ${abkai}`}
                    aria-label={`Type ${abkai}`}
                    onClick={() => insertAbkai(abkai)}
                  >
                    {abkai}
                  </button>
                ) : (
                  abkai
                )}
              </th>
              {(tab.alone ? [alone, initial, medial, final] : [initial, medial, final]).map((form) => (
                <td key={form}>
                  <span className="manchu letter" lang="mnc">
                    {form}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="resources">
        <li>
          <a
            href="https://www.manchustudiesgroup.org/wp-content/uploads/2020/06/Manchu-script-Roth-Li.pdf"
            target="_blank"
            rel="noreferrer"
          >
            The Manchu script (Roth Li, PDF)
          </a>
        </li>
        <li>
          <a
            href="https://www.manchustudiesgroup.org/introduction-to-manchu-in-21-lessons/"
            target="_blank"
            rel="noreferrer"
          >
            Introduction to Manchu in 21 Lessons
          </a>
        </li>
      </ul>
    </aside>
  );
}
