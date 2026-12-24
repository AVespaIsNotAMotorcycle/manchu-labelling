export const CATEGORIES = [
  ["manchu", "Manchu"],
  ["chinese", "Chinese"],
  ["other_script", "Other script"],
  ["non_text", "Not text"],
  ["illegible", "Illegible"],
  ["bad_crop", "Bad crop"],
] as const;

export const categoryName = (value: string): string =>
  CATEGORIES.find(([category]) => category === value)?.[1] ?? value;

const NOT_MANCHU = CATEGORIES.filter(([value]) => value !== "manchu");

/**
 * Asks whether the image is Manchu, and if not, what it is instead. Choosing "Not Manchu" sets the
 * category to "" until the user picks one, so that no answer is chosen for them.
 */
export function CategoryField(props: { value: string; onChange: (value: string) => void }) {
  const isManchu = props.value === "manchu";
  return (
    <div className="category">
      <fieldset>
        <legend>What is in this image?</legend>
        <div className="switch">
          <label>
            <input
              type="radio"
              name="category"
              value="manchu"
              checked={isManchu}
              onChange={() => props.onChange("manchu")}
            />
            Manchu
          </label>
          <label>
            <input
              type="radio"
              name="category"
              value="not_manchu"
              checked={!isManchu}
              onChange={() => props.onChange("")}
            />
            Not Manchu
          </label>
        </div>
      </fieldset>
      {!isManchu && (
        <fieldset className="not-manchu">
          <legend>What is it?</legend>
          <div className="kinds">
            {NOT_MANCHU.map(([value, name]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="kind"
                  value={value}
                  checked={props.value === value}
                  onChange={() => props.onChange(value)}
                />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
