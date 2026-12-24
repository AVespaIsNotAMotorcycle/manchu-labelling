import { abkaiToManchu, manchuToMollendorff } from "@manchu-labelling/script";
import { useEffect, useRef } from "react";

import { clearActiveAbkaiField, setActiveAbkaiField } from "../abkai-input.ts";

/** The server refuses anything longer. No Manchu word comes close. */
const MAX_LENGTH = 100;

export function AbkaiField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
  /** The main question on the screen, with large letters on a ruled line. */
  large?: boolean;
}) {
  const { text, invalid } = abkaiToManchu(props.value);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(props);
  latest.current = props;

  // The letter reference types into this field at the cursor, as if the user had typed it.
  const field = useRef({
    insert(addition: string) {
      const element = input.current;
      const { value, onChange } = latest.current;
      const start = element?.selectionStart ?? value.length;
      const end = element?.selectionEnd ?? value.length;
      const next = value.slice(0, start) + addition + value.slice(end);
      if (next.length > MAX_LENGTH) return;
      onChange(next);
      requestAnimationFrame(() => {
        element?.focus();
        element?.setSelectionRange(start + addition.length, start + addition.length);
      });
    },
  });
  useEffect(() => {
    const current = field.current;
    if (props.autoFocus) setActiveAbkaiField(current);
    return () => clearActiveAbkaiField(current);
  }, [props.autoFocus]);

  return (
    <div className={props.large ? "abkai-field large" : "abkai-field"}>
      <label htmlFor={props.id}>{props.label}</label>
      <input
        ref={input}
        id={props.id}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={MAX_LENGTH}
        autoFocus={props.autoFocus}
        disabled={props.disabled}
        value={props.value}
        onFocus={() => setActiveAbkaiField(field.current)}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {/* The line keeps its height when empty, so that the fields below do not move while typing. */}
      <div className="abkai-note">
        {invalid.length > 0 ? (
          <span role="alert">Not Abkai: {invalid.map((character) => (character === " " ? "space" : character)).join(" ")}</span>
        ) : (
          text && `Möllendorff: ${manchuToMollendorff(text).text}`
        )}
      </div>
    </div>
  );
}
