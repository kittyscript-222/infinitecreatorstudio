# Before you post

Open a saved carousel or reel and expand **Before you post · Forecast**. Choose engagement, shares, saves or comments. Add a second opening to compare with the draft and its available variants. Check post potential again after edits. Switching lines changes only the first slide or beat. Check the caption and undo if needed.

For useful records, use the real opening as the title in Performance and collect counts consistently at the same age, ideally 48 hours. Keep client accounts separate. Track leads and bookings in Content Director, including zeros. Missing records stay unknown.

## What the rate means

The unit is actions per 1,000 accounts reached. Engagement adds likes, comments, shares and saves. People may take multiple actions. The rate is neither a probability nor a forecast of total views. The middle half describes past posts. It is not a prediction interval.

- The server reads up to 200 matching posts from the last year. It uses the draft’s workspace, account, platform and format. Unassigned drafts use unassigned workspace posts. For non-Instagram reels with fewer than eight Reel rows, a larger Video cohort can be used separately.
- One measurement per post qualifies, the earliest retained snapshot with at least 100 reach, aged 24 hours to 90 days. Prefer the first week once eight qualify. Otherwise use the larger age group. Keep the later group separate. With fewer than eight, show copy guidance only.
- The benchmark is the median individual post rate. For each opening, compare shared title terms, question, number, first person, direct address, instructional and problem cues, and length. Retain up to 12 neighbors, downweight smaller samples and halve weight every 120 days. Clip training rates at the 10th and 90th percentiles. Shrink toward four median-weight observations. Require three neighbors and a combined weight of one.
- For up to 40 later posts, fit using only measurements recorded before each publication, with at least 12 earlier observations. Compare average absolute errors against the contemporaneous median. Pair agreement compares estimated and observed departures from each post’s own median. Tied outcomes are omitted and tied predictions receive half credit. Pairs share posts and are not independent trials.
- Enable opening estimates only after at least 12 tests and 30 comparable pairs, 60% ordering agreement, a 5% reduction in mean absolute error and improvement in both halves. Call a leader only where two supported lines differ at the top by more than the historical average error. These are conservative product rules, not significance tests. The same historical replay informs the switch and displayed diagnostics. Future performance can differ.
- Reader wording, objections, evidence, decision stage and prompts to act guide editing. They never add points to an engagement forecast. Recorded leads and bookings are descriptive because the outcome records lack reliable observation times. No raw customer or post data goes to an AI provider for this check.

## Research and limitations

- [Persuasion Strategies in Advertisements](https://github.com/midas-research/persuasion-advertisements/blob/main/index.html) describes categories including evidence and informational influence. Annotation categories do not establish causal effects on sales.
- [X Heavy Ranker](https://github.com/twitter/the-algorithm-ml/blob/main/projects/home/recap/README.md) describes separate engagement targets. The studio likewise distinguishes actions. This is not evidence about Instagram’s current weights.
- [SKAPP reference implementation](https://github.com/craftingcodegig/skapp) and [AAAI paper](https://doi.org/10.1609/aaai.v39i1.32078) motivate retrieving relevant examples. The studio uses transparent title similarity. It lacks comparable historical footage, viewer retention and distribution data.
- [Scikit-learn's time-series example](https://github.com/scikit-learn/scikit-learn/blob/main/examples/applications/plot_time_series_lagged_features.py) explains why random splits can overstate forecasting performance. Imported rows measured together cannot retroactively train predictions for one another. Current titles, retained snapshots and cohort selection can still introduce retrospective bias.

## Public-data sensitivity check

The [119-row Instagram sample](https://github.com/SurajGusain0007/Instagram-Reach-Analysis/blob/c76d137cdd0e79cd7a430602387eff6d010b2f6c/Instagramdata.csv) has impressions, no unique reach, and no publication times. This offline exercise substitutes impressions, uses the first 120 caption characters and assigns synthetic three-day spacing with measurements after two days. There were only 90 distinct captions. No sample data is used in the product.

| Order          | Engagement error | Median error | Pair agreement | Goals passing all gates |
| -------------- | ---------------: | -----------: | -------------: | ----------------------- |
| File           |            17.56 |        18.37 |          71.9% | Saves                   |
| Reverse        |            12.93 |        13.56 |          58.3% | Comments                |
| Seeded shuffle |            14.01 |        15.64 |          70.1% | Engagement, Saves       |

Each run scored 40 later rows. The same sample yields different decisions under different synthetic orders. These figures cannot measure production accuracy. The model should be reassessed on independent, prospectively recorded outcomes before reducing the thresholds.

## Comparing goals and reviewing misses

One check runs all four goals against the same history. Select a metric to see that goal’s evidence and advice. Each goal passes or fails its own tests. A leader also requires support for the current opening. Reader warnings stay visible even when a line ranks first. Check similar posts for each alternative before applying it.

**Which posts count?** groups the available dated, titled posts by the age of their first qualifying measurement. Only one group contributes to the comparison. For non-Instagram reels with a sparse sample, the fallback uses the larger qualifying cohort.

**Replay recent predictions** shows up to five retrospective simulations from the latest test window. The model and median use prior measurements. Actual is the first qualifying observation for that post. The median and 90th percentile absolute errors summarize the entire test window. These are historical errors, not prospective forecasts recorded at publishing time.
