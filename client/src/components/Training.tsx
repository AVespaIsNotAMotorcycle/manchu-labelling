import { abkaiToManchu } from "@manchu-labelling/script";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import {
  answerQuiz,
  getQuizItem,
  resetQuiz,
  type QuizFeedback,
  type QuizItem,
  type QuizPhase,
  type QuizProgress,
} from "../api.ts";
import { AbkaiField } from "./AbkaiField.tsx";
import { categoryName, CategoryField } from "./CategoryField.tsx";
import { CropImage } from "./CropImage.tsx";
import { DisputeForm } from "./DisputeForm.tsx";
import { diffLetters } from "../letter-diff.ts";
import { Frame, Sheet } from "./Frame.tsx";
import { Reading } from "./Reading.tsx";
import { Reference } from "./Reference.tsx";

function Introduction({ onStart, lostToChecks }: { onStart: () => void; lostToChecks: boolean }) {
  return (
    <section className="introduction">
      <h1>Training</h1>
      {lostToChecks && (
        <p className="notice" role="status">
          Some of your recent labels did not match what we expected, so please take the quiz again before
          you go back to labelling. The labels you have already made are kept.
        </p>
      )}
      <p>
        Before you label, this quiz checks that you can read the script. For each image, say what it
        shows. If it is Manchu, type exactly what is written, using Abkai. The letter reference and its
        links are there to help, so use them whenever you like.
      </p>
      <p>
        You will see the answer after each image. The quiz has three phases, and each one needs{" "}
        <strong>8 correct answers in a row</strong>:
      </p>
      <ol>
        <li>
          <strong>Synthetic:</strong> words rendered in Manchu fonts.
        </li>
        <li>
          <strong>Printed:</strong> photos of printed Manchu words.
        </li>
        <li>
          <strong>Manuscript:</strong> images from handwritten volumes. Some of these are not Manchu.
        </li>
      </ol>
      <p>
        Once you pass a phase, you will not need to repeat it, unless you choose to start the quiz
        again. After the synthetic phase, you can go back
        and practise on synthetic images whenever you like, and those answers will not affect your
        progress.
      </p>
      <h2>Hidden checks</h2>
      <p>
        Once you start labelling, some images will have answers we already know. We will not tell you
        which ones they are. If your accuracy on them is too low, your labels will not be counted until
        it improves. Later labels can still count, so a bad patch is not permanent.
      </p>
      <p>
        You can see your overall accuracy on the Progress page. Past test images appear there after a
        delay, and you can dispute any answer that you think is wrong, including answers in this quiz.
      </p>
      <button type="button" className="primary" onClick={onStart} autoFocus>
        Start the quiz
      </button>
    </section>
  );
}

const CHECK = "M3 8.5 6.5 12 13 4.5";
const CROSS = "M4 4 12 12M12 4 4 12";

function AnswerMark({ correct }: { correct: boolean | undefined }) {
  if (correct === undefined) return <li className="mark" aria-label="Not answered yet" />;
  return (
    <li className={correct ? "mark right" : "mark wrong"}>
      <svg viewBox="0 0 16 16" role="img" aria-label={correct ? "Correct" : "Wrong"}>
        <path d={correct ? CHECK : CROSS} />
      </svg>
    </li>
  );
}

const PHASE_NAMES: Record<string, string> = {
  synthetic: "Synthetic",
  printed: "Printed",
  manuscript: "Manuscript",
};

function PhaseSteps({ phases, current }: { phases: QuizPhase[]; current: number }) {
  return (
    <ol className="phases" aria-label="Quiz phases">
      {phases.map(({ phase, passed }, index) => (
        <li
          key={phase}
          className={passed ? "done" : index === current ? "active" : undefined}
          aria-current={index === current ? "step" : undefined}
        >
          {passed && (
            <svg viewBox="0 0 16 16" role="img" aria-label="Passed">
              <path d={CHECK} />
            </svg>
          )}
          {PHASE_NAMES[phase] ?? phase}
        </li>
      ))}
    </ol>
  );
}

function ProgressMeter({ progress, practice }: { progress: QuizProgress; practice: boolean }) {
  const { phases } = progress;
  const current = phases.findIndex(({ passed }) => !passed);
  const phase = phases[current];
  const next = phases[current + 1];

  let detail;
  if (practice) {
    detail = <p>Practice with synthetic images. These answers do not affect your progress.</p>;
  } else if (!phase) {
    detail = <p>You have passed every phase.</p>;
  } else {
    const goal = next ? `to move on to ${PHASE_NAMES[next.phase]?.toLowerCase()}` : "to qualify";
    const slots = Array.from({ length: phase.length }, (_, index) => phase.recent[index]);
    detail = (
      <>
        <p>
          {phase.needed} more correct in a row {goal}
        </p>
        <ol className="marks" aria-label={`Your last ${phase.length} answers in this phase, oldest first`}>
          {slots.map((correct, index) => (
            <AnswerMark key={index} correct={correct} />
          ))}
        </ol>
      </>
    );
  }

  return (
    <section className="progress" aria-label="Quiz progress">
      <PhaseSteps phases={phases} current={practice ? -1 : current} />
      <div className="progress-detail">{detail}</div>
    </section>
  );
}

/** Shows the correct reading letter by letter, marking letters the user missed or added. */
function LetterDiff({ expected, given }: { expected: string; given: string }) {
  const letters = diffLetters(expected, given);
  const missing = letters.filter(({ kind }) => kind === "missing").length;
  const extra = letters.filter(({ kind }) => kind === "extra").length;
  return (
    <div className="letter-diff">
      <h2>Letter by letter</h2>
      <p className="diff-letters" aria-label={`${missing} letters missed and ${extra} letters added`}>
        {letters.map(({ abkai, kind }, index) => (
          <span key={index} className={kind === "same" ? undefined : `diff-${kind}`}>
            {kind === "missing" && <span className="visually-hidden">missing </span>}
            {kind === "extra" && <span className="visually-hidden">extra </span>}
            {abkai}
          </span>
        ))}
      </p>
      <p className="hint">
        Underlined letters are in the answer but not your reading. Struck letters are in your reading but not
        the answer.
      </p>
    </div>
  );
}

function Feedback(props: {
  item: QuizItem;
  given: { category: string; abkai: string };
  result: QuizFeedback;
  practice: boolean;
  onNext: () => void;
  onFinish: () => void;
  /** Links to practise or start again. */
  links: ReactNode;
}) {
  const { item, given, result, practice, onNext, onFinish } = props;
  const { answer, correct, progress } = result;
  const [dispute, setDispute] = useState<"closed" | "open" | "sent">("closed");
  const givenManchu = abkaiToManchu(given.abkai).text;
  return (
    <>
      <figure className="column answer-column">
        <figcaption>Image</figcaption>
        <div className="crop-window">
          <CropImage src={item.imageUrl} />
        </div>
      </figure>
      {answer.manchu && (
        <figure className="column answer-column">
          <figcaption>Correct reading</figcaption>
          <Reading text={answer.manchu} />
        </figure>
      )}
      {!correct && given.category === "manchu" && (
        <figure className="column answer-column">
          <figcaption>Your reading</figcaption>
          <Reading text={givenManchu} wrong />
        </figure>
      )}
      <section className="column result-column" aria-label="Result">
        <h1 className={correct ? "verdict" : "verdict wrong"} role="status">
          {correct ? "Correct" : "Not quite"}
        </h1>
        {!correct && answer.manchu && given.category === "manchu" && givenManchu && (
          <LetterDiff expected={answer.manchu} given={givenManchu} />
        )}
        <dl>
          {!answer.abkai && (
            <>
              <dt>Answer</dt>
              <dd>{categoryName(answer.category)}</dd>
            </>
          )}
          {answer.abkai && (
            <>
              <dt>Abkai</dt>
              <dd>{answer.abkai}</dd>
              <dt>Möllendorff</dt>
              <dd>{answer.mollendorff}</dd>
            </>
          )}
          {!correct && (
            <>
              <dt>You said</dt>
              <dd>{given.category === "manchu" ? given.abkai : categoryName(given.category)}</dd>
            </>
          )}
          <dt>Source</dt>
          <dd>{result.source}</dd>
        </dl>
        {progress.qualified && !practice ? (
          <>
            <p>
              <strong>You are ready to label.</strong>
            </p>
            <button type="button" className="main-action" onClick={onFinish} autoFocus>
              Start labelling
            </button>
          </>
        ) : (
          <button type="button" className="main-action" onClick={onNext} autoFocus>
            Next image
          </button>
        )}
        {dispute === "open" && (
          <DisputeForm
            kind="quiz"
            id={item.id}
            initial={{ category: given.category, abkai: given.abkai }}
            onCancel={() => setDispute("closed")}
            onDone={() => setDispute("sent")}
          />
        )}
        {dispute === "sent" && <p className="hint">Thank you. A reviewer will look at this answer.</p>}
        <div className="links">
          {dispute === "closed" && (
            <button type="button" className="link" onClick={() => setDispute("open")}>
              I think this answer is wrong
            </button>
          )}
          {props.links}
        </div>
      </section>
    </>
  );
}

function Question(props: {
  item: QuizItem;
  onAnswered: (given: { category: string; abkai: string }, result: QuizFeedback) => void;
  scriptClass: string;
  practice: boolean;
  links: ReactNode;
}) {
  const { item, onAnswered, scriptClass, practice } = props;
  const [category, setCategory] = useState("manchu");
  const [abkai, setAbkai] = useState("");
  const [error, setError] = useState("");

  const isManchu = category === "manchu";
  const preview = abkaiToManchu(abkai);
  const ready = isManchu
    ? preview.text !== "" && preview.invalid.length === 0
    : category !== "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    try {
      const result = await answerQuiz(
        scriptClass,
        { category, ...(isManchu ? { transcription: abkai } : {}) },
        practice,
      );
      onAnswered({ category, abkai }, result);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <form className="column-group" onSubmit={submit}>
      <figure className="column image-column">
        <figcaption>Image</figcaption>
        <div className="crop-window">
          <CropImage src={item.imageUrl} />
        </div>
      </figure>
      {/* Kept when the image is not Manchu, so that the fields do not move. */}
      <figure className="column reading-column">
        <figcaption>Your reading</figcaption>
        <Reading text={isManchu ? preview.text : ""} />
      </figure>
      <div className="column form-column">
        <CategoryField value={category} onChange={setCategory} />
        {isManchu && (
          <div>
            <AbkaiField
              id="quiz-answer"
              label="What is written (Abkai)"
              value={abkai}
              onChange={setAbkai}
              autoFocus
              large
            />
            <p className="hint">Type exactly what is written.</p>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="main-action" disabled={!ready}>
          Check answer
        </button>
        <div className="links">{props.links}</div>
      </div>
    </form>
  );
}

const RESET_WARNING =
  "Start the quiz again from the first phase? Your progress in every phase will be cleared, and you " +
  "will not be able to label until you pass again. Labels you have already made are kept.";

export function Training(props: {
  scriptClass: string;
  onQualified: () => void;
  onReset: () => void;
}) {
  const { scriptClass, onQualified, onReset } = props;
  const [item, setItem] = useState<QuizItem | null | undefined>(undefined);
  const [progress, setProgress] = useState<QuizProgress | null>(null);
  const [started, setStarted] = useState(false);
  const [practice, setPractice] = useState(false);
  const [answered, setAnswered] = useState<{
    given: { category: string; abkai: string };
    result: QuizFeedback;
  } | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  /** Set when a qualified user chooses to keep answering quiz images. */
  const [keepGoing, setKeepGoing] = useState(false);

  function loadNext() {
    setAnswered(null);
    setItem(undefined);
    getQuizItem(scriptClass, practice)
      .then((next) => {
        setItem(next.item);
        setProgress(next.progress);
      })
      .catch((failure: Error) => setError(failure.message));
  }

  useEffect(loadNext, [scriptClass, practice, round]);

  const isNew = progress?.answered === 0;
  const shown = answered?.result.progress ?? progress;
  const canReset = Boolean(shown && (shown.answered > 0 || shown.qualified)) && !practice;
  // Once qualified, the quiz ends here instead of carrying on with more images.
  const finished = Boolean(progress?.qualified) && !practice && !keepGoing && !answered;

  async function startAgain() {
    if (!window.confirm(RESET_WARNING)) return;
    try {
      await resetQuiz(scriptClass);
      setError("");
      setStarted(false);
      setRound((value) => value + 1);
      onReset();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  const phaseIndex = shown?.phases.findIndex(({ passed }) => !passed) ?? -1;
  const spine =
    shown && phaseIndex >= 0 && !practice ? { count: phaseIndex + 1, caption: `of ${shown.phases.length}` } : {};
  const introducing = Boolean(progress && isNew && !started);

  const links = (
    <>
      {practice ? (
        <button type="button" className="link" onClick={() => setPractice(false)}>
          Back to the quiz
        </button>
      ) : (
        shown?.phases[0]?.passed && (
          <button type="button" className="link" onClick={() => setPractice(true)}>
            Practise with synthetic images
          </button>
        )
      )}
      {canReset && (
        <button type="button" className="link" onClick={startAgain}>
          Start the quiz again
        </button>
      )}
    </>
  );

  let content;
  if (introducing && progress) {
    content = (
      <Sheet>
        <Introduction onStart={() => setStarted(true)} lostToChecks={progress.lostToChecks} />
      </Sheet>
    );
  } else if (finished) {
    content = (
      <Sheet className="qualified">
        <h1>You are qualified to label</h1>
        <p>You can start labelling now. You can also keep practising, which does not change anything.</p>
        <div className="actions">
          <button type="button" className="primary" onClick={onQualified} autoFocus>
            Start labelling
          </button>
          <button type="button" onClick={() => setKeepGoing(true)}>
            Keep answering quiz images
          </button>
        </div>
        <div className="links">{links}</div>
      </Sheet>
    );
  } else if (item && answered) {
    content = (
      <Feedback
        item={item}
        given={answered.given}
        result={answered.result}
        practice={practice}
        onNext={loadNext}
        onFinish={onQualified}
        links={links}
      />
    );
  } else if (item) {
    content = (
      <>
        <Question
          key={item.id}
          item={item}
          scriptClass={scriptClass}
          practice={practice}
          onAnswered={(given, result) => setAnswered({ given, result })}
          links={links}
        />
        <Reference />
      </>
    );
  } else {
    content = (
      <Sheet>
        {item === undefined && !error && <p className="status">Loading…</p>}
        {item === null && <p className="status">There are no quiz images yet.</p>}
        {item === null && <div className="links">{links}</div>}
      </Sheet>
    );
  }

  return (
    <>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {shown && !introducing && <ProgressMeter progress={shown} practice={practice} />}
      <Frame {...spine}>{content}</Frame>
    </>
  );
}
