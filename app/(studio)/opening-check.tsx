import { openingIssue } from "@/lib/creative-transfer";
import { openingReview } from "@/lib/radar";

export default function OpeningCheck({
  options,
  chosen,
  pick,
}: {
  options: string[];
  chosen: number;
  pick: (n: number) => void;
}) {
  const results = options.map(openingReview);
  const current = results[chosen];
  const issue = openingIssue(options[chosen]);
  const better = results.reduce(
    (best, result, i) =>
      result.score > (results[best]?.score ?? current.score) &&
      !openingIssue(options[i])
        ? i
        : best,
    -1,
  );
  return (
    <details>
      <summary>Opening check · {current.words} words</summary>
      <div className="fields">
        <small>
          The checklist starts at 8/10 and deducts two points per writing flag.
          This checks the selected line before audience and performance context.
          It cannot predict reach.
        </small>
        {current.flags.map((flag) => (
          <small key={flag}>{flag}</small>
        ))}
        {issue ? (
          <small>For the first slide or beat · {issue}</small>
        ) : (
          !current.flags.length && (
            <small>
              No common writing flags. Check the claim against your source.
            </small>
          )
        )}
        {better >= 0 && (
          <button
            type="button"
            className="small secondary"
            onClick={() => pick(better)}
          >
            Try {results[better].score}/10 · “{options[better]}”
          </button>
        )}
      </div>
    </details>
  );
}
