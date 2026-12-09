# Groups of neurons

Five groups of neurons that hold a sleeper awake or asleep, each of which a night can be played with. In the app they are a
board of five strips, on the Neurons sheet. A teaching model. Each group is a level and nothing more: no dose of anything is shown, and a brain has more groups than these five, which make up for one another more than a strip does.

This page is written from the engine's own data (`packages/engine/src/model/mechanisms.ts`) by `npm run mechanisms`, so it
cannot fall behind the code. Every source on it was read, and each says how much of it: an abstract, or the text of the article.

## How a level reaches a night

Each group has a level: none of it (0), as a healthy sleeper has it (1), or twice as much (2), and anywhere between. A level
changes numbers of the engine and nothing else. Under a healthy sleeper’s level the group’s table for less is applied, as
strongly as the share of the group that is gone; over it, the table for more. Between two levels a change grows in proportion.

With every group at a healthy sleeper’s level no number is changed, and the night is the same night to the last sample. A
night with a level set is made by the same drivers and scored by the same rules as any other: this is no second simulator.

A condition and a substance can be levels too. Narcolepsy takes as much of the orexin group as it is severe, and has no table
of its own. Coffee blocks a share of adenosine’s signal for as long as the caffeine lasts: 0.3 of it for a cup at its
strongest. Each takes its share of what the group is set to, so that none of a group twice over is still none of it.

From the command line, `npm run night -- --levels orexin:0,adenosine:0.7` makes such a night.

## The five groups

For each group: what it is, what a night is like with none of it and with twice as much, how firm that is and what the doubt
is, where it was read, and the numbers of the engine it changes. A change is written as what a number is multiplied by, what
is added to it, or what it is brought to.

### Orexin

- **Signals with:** orexin, also called hypocretin.
- **Where:** the lateral hypothalamus.
- **What it does:** Reaches the regions that keep a sleeper awake, and holds wakefulness steady.
- **With none of it:** Sleep comes at once, goes straight into REM as often as not, and is broken all night: narcolepsy.
- **With twice as much:** Sleep is slower to come and steadier once it has, with the first REM period a little later.
- **How firm:** Firm. That narcolepsy comes with the loss of these neurons is firm. What twice as much orexin does to a night is this model’s guess: no source that was read says.
- **Read:** [Xu Q, Chen Y, Wang T, Zhu Q, Xu J, Zhang L. 2025. A comprehensive review of current and emerging treatments for narcolepsy type 1. J Clin Med 14(23):8444](https://europepmc.org/article/MED/41375746). The review’s introduction and its section on the orexin system, as Europe PMC gives them: orexin neurons of the lateral hypothalamus project widely to the regions that regulate arousal, maintaining and stabilizing wakefulness; narcolepsy type 1 comes with their loss or silencing, and with orexin in the cerebrospinal fluid under 110 pg/mL.

| Parameter                | What the number is                                                                                                                          | With none of it | With twice as much |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------ |
| `rem.at_onset`           | Chance that REM sleep comes within minutes of falling asleep at the start of the night, with next to no NREM sleep before it.               | + 0.6           | as it is           |
| `onset.minutes`          | Mean time for the walk toward sleep to arrive, at a normal bedtime after a normal day. It sets how long falling asleep takes.               | × 0.4           | × 1.3              |
| `awakening.chance_at_25` | Chance that an arousal becomes an awakening, in a healthy 25-year-old.                                                                      | × 1.8           | × 0.7              |
| `arousal.per_hour_at_25` | Arousals per hour of sleep in a healthy 25-year-old.                                                                                        | × 1.5           | as it is           |
| `nrem.first_share`       | Length of the first NREM episode of the night, as a share of what sleep pressure would make it. Less, and the first REM period comes early. | as it is        | × 1.12             |

### Wake tone

- **Signals with:** noradrenaline, serotonin and histamine.
- **Where:** the locus coeruleus, the dorsal raphe and the tuberomammillary nucleus.
- **What it does:** Three groups that hold sleep off: they quiet the preoptic group, which quiets them in turn, and what they release holds REM sleep off. They move the same numbers of a night, so they are one strip here.
- **With none of it:** Sleep comes fast and holds, and REM sleep comes early and long.
- **With twice as much:** Sleep is slow to come, light and broken, the heart is faster, and REM sleep is held off.
- **How firm:** Supported. Take the group that makes noradrenaline or serotonin away in an animal and REM sleep changes relatively little, far less than this strip changes a night: the others, and groups this board does not have, make up for it.
- **Read:** [Arrigoni E, Fuller PM. 2022. The sleep-promoting ventrolateral preoptic nucleus: what have we learned over the past 25 years? Int J Mol Sci 23(6):2905](https://europepmc.org/article/MED/35328326). The review’s text, as Europe PMC gives it: many neurons of the nucleus fire faster in sleep than in wake, and hold GABA and galanin; the groups that make histamine, noradrenaline and serotonin inhibit it, and it them; rats with lesions of it on both sides had about 40 to 50 % less sleep, in pieces, and animals that have lost all of it still sleep, other groups making up for it in part; that adenosine acts through it is a model that remains to be tested.
- **Read:** [Fuller PM, Saper CB, Lu J. 2007. The pontine REM switch: past and present. J Physiol 584(3):735–741](https://europepmc.org/article/MED/17884926). Abstract, as Europe PMC gives it: monoamines inhibit REM sleep; and lesions of the nuclei that make noradrenaline or serotonin change REM sleep relatively little.

| Parameter                | What the number is                                                                                                                          | With none of it | With twice as much |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------ |
| `onset.minutes`          | Mean time for the walk toward sleep to arrive, at a normal bedtime after a normal day. It sets how long falling asleep takes.               | × 0.55          | × 1.9              |
| `arousal.per_hour_at_25` | Arousals per hour of sleep in a healthy 25-year-old.                                                                                        | × 0.7           | × 1.6              |
| `awakening.chance_at_25` | Chance that an arousal becomes an awakening, in a healthy 25-year-old.                                                                      | × 0.7           | × 1.5              |
| `rem.longest_minutes`    | Length a REM period would have with no sleep pressure left and the body clock neutral.                                                      | × 1.35          | × 0.6              |
| `nrem.first_share`       | Length of the first NREM episode of the night, as a share of what sleep pressure would make it. Less, and the first REM period comes early. | × 0.7           | × 1.4              |
| `onset.noise`            | How much the walk toward sleep wanders. It sets the spread of the time to fall asleep and its long tail.                                    | as it is        | × 0.72             |
| `nrem.peak_depth_gain`   | How much sleep pressure deepens an NREM episode.                                                                                            | as it is        | × 0.82             |
| `heart.light`            | Heart rate in light NREM sleep.                                                                                                             | as it is        | + 6                |
| `heart.deep`             | Heart rate in deep NREM sleep.                                                                                                              | as it is        | + 6                |
| `heart.rem`              | Heart rate in REM.                                                                                                                          | as it is        | + 6                |

### The preoptic group

- **Signals with:** GABA and galanin.
- **Where:** the ventrolateral preoptic nucleus, in the preoptic part of the hypothalamus.
- **What it does:** Neurons that fire faster in sleep than in wake, and quiet the groups that hold sleep off: the sleep side of the switch.
- **With none of it:** Sleep still comes, and does not hold: about half of it is lost, and what is left is in pieces.
- **With twice as much:** Sleep comes sooner, goes deeper and is steadier.
- **How firm:** Firm. They hold sleep on, and are not all that does: an animal that has lost the whole nucleus still sleeps, and other groups that this board does not have make up for part of the loss.
- **Read:** [Arrigoni E, Fuller PM. 2022. The sleep-promoting ventrolateral preoptic nucleus: what have we learned over the past 25 years? Int J Mol Sci 23(6):2905](https://europepmc.org/article/MED/35328326). The review’s text, as Europe PMC gives it: many neurons of the nucleus fire faster in sleep than in wake, and hold GABA and galanin; the groups that make histamine, noradrenaline and serotonin inhibit it, and it them; rats with lesions of it on both sides had about 40 to 50 % less sleep, in pieces, and animals that have lost all of it still sleep, other groups making up for it in part; that adenosine acts through it is a model that remains to be tested.

| Parameter                | What the number is                                                                                                            | With none of it | With twice as much |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------ |
| `onset.minutes`          | Mean time for the walk toward sleep to arrive, at a normal bedtime after a normal day. It sets how long falling asleep takes. | × 2.2           | × 0.75             |
| `onset.noise`            | How much the walk toward sleep wanders. It sets the spread of the time to fall asleep and its long tail.                      | × 0.72          | as it is           |
| `arousal.per_hour_at_25` | Arousals per hour of sleep in a healthy 25-year-old.                                                                          | × 2.2           | × 0.65             |
| `awakening.chance_at_25` | Chance that an arousal becomes an awakening, in a healthy 25-year-old.                                                        | × 2.3           | × 0.6              |
| `awakening.tail`         | How fast long awakenings get rare: the chance that one outlasts a time falls as that time to the power of minus this.         | × 0.67          | as it is           |
| `nrem.peak_depth_gain`   | How much sleep pressure deepens an NREM episode.                                                                              | × 0.7           | × 1.15             |
| `nrem.pressure_minutes`  | How much sleep pressure lengthens an NREM episode: deep sleep holds REM off.                                                  | × 0.55          | as it is           |
| `nrem.min_minutes`       | Length of an NREM episode when sleep pressure is spent.                                                                       | × 0.55          | as it is           |

### Adenosine

- **Signals with:** adenosine.
- **Where:** wherever the cells of the brain use energy: it is a by-product of that.
- **What it does:** A substance of the body’s own that regulates sleep. Here it stands for sleep pressure, which builds up through the hours awake and is cleared in sleep.
- **With none of it:** A night after coffee, which blocks its signal: sleep is slower to come, lighter and more broken.
- **With twice as much:** A night after a day twice as long: sleep comes fast, deep and steady.
- **How firm:** Supported. That adenosine carries sleep pressure is the usual account, and it is not the only candidate; how it reaches the sleep switch is, in a review’s words, a model that remains to be tested.
- **Read:** [Reichert CF, Deboer T, Landolt HP. 2022. Adenosine, caffeine, and sleep–wake regulation: state of the science and perspectives. J Sleep Res 31(4):e13597](https://europepmc.org/article/MED/35575450). Abstract, as Europe PMC gives it: caffeine acts as an antagonist at the receptors that adenosine binds; adenosine is widely accepted as a substance of the body’s own that regulates sleep.
- **Read:** [Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG. 2010. Mammalian sleep dynamics: how diverse features arise from a common physiological framework. PLoS Comput Biol 6(6):e1000826](https://europepmc.org/article/MED/20585613). The paper’s introduction and results, as Europe PMC gives them: a drive of sleep pressure and a drive of the clock both reach the sleep-promoting group, and between them bring on the change from wake to sleep and back; the clock is set by light and reaches that group from the suprachiasmatic nucleus; adenosine is named among what may carry the pressure.
- **Read:** [Arrigoni E, Fuller PM. 2022. The sleep-promoting ventrolateral preoptic nucleus: what have we learned over the past 25 years? Int J Mol Sci 23(6):2905](https://europepmc.org/article/MED/35328326). The review’s text, as Europe PMC gives it: many neurons of the nucleus fire faster in sleep than in wake, and hold GABA and galanin; the groups that make histamine, noradrenaline and serotonin inhibit it, and it them; rats with lesions of it on both sides had about 40 to 50 % less sleep, in pieces, and animals that have lost all of it still sleep, other groups making up for it in part; that adenosine acts through it is a model that remains to be tested.

| Parameter                | What the number is                                                                                                              | With none of it | With twice as much |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------ |
| `onset.minutes`          | Mean time for the walk toward sleep to arrive, at a normal bedtime after a normal day. It sets how long falling asleep takes.   | × 2.5           | × 0.5              |
| `nrem.peak_depth_gain`   | How much sleep pressure deepens an NREM episode.                                                                                | × 0.667         | × 1.3              |
| `arousal.per_hour_at_25` | Arousals per hour of sleep in a healthy 25-year-old.                                                                            | × 1.4           | × 0.8              |
| `awakening.chance_at_25` | Chance that an arousal becomes an awakening, in a healthy 25-year-old.                                                          | × 1.67          | × 0.7              |
| `spindle.more`           | How many times the spindles a sleeper would have there are: as many, but for what was taken. Some medicines bring more of them. | × 1.2           | as it is           |

### The clock

- **Signals with:** a rhythm of about 24 hours, passed on by way of the dorsomedial hypothalamus.
- **Where:** the suprachiasmatic nucleus.
- **What it does:** A swing of about 24 hours, set by light, that reaches the sleep switch. In this engine it pushes toward wake through the day, hardest in the evening.
- **With none of it:** A night with no time of day: falling asleep is no harder in the evening, and a clock that a journey left behind costs nothing.
- **With twice as much:** A night whose hour matters more: harder to fall asleep in the evening, and a clock left behind costs more.
- **How firm:** Firm. That there is a clock, and where, is firm. In a night at the usual hours it changes little here: in this engine it sets when sleep comes more than how much. Its light is not on this board.
- **Read:** [Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG. 2010. Mammalian sleep dynamics: how diverse features arise from a common physiological framework. PLoS Comput Biol 6(6):e1000826](https://europepmc.org/article/MED/20585613). The paper’s introduction and results, as Europe PMC gives them: a drive of sleep pressure and a drive of the clock both reach the sleep-promoting group, and between them bring on the change from wake to sleep and back; the clock is set by light and reaches that group from the suprachiasmatic nucleus; adenosine is named among what may carry the pressure.

| Parameter          | What the number is                                                                              | With none of it | With twice as much |
| ------------------ | ----------------------------------------------------------------------------------------------- | --------------- | ------------------ |
| `clock.harmonic_1` | First harmonic of the body clock's daily swing.                                                 | × 0             | × 2                |
| `clock.harmonic_2` | Second harmonic: it skews the swing, so the push toward wake builds slowly and falls away fast. | × 0             | × 2                |
| `clock.harmonic_3` | Third harmonic of the daily swing.                                                              | × 0             | × 2                |
| `clock.harmonic_4` | Fourth harmonic of the daily swing.                                                             | × 0             | × 2                |
| `clock.harmonic_5` | Fifth harmonic of the daily swing.                                                              | × 0             | × 2                |
| `clock.rem_swing`  | How much the body clock lengthens REM periods at its best time and shortens them at its worst.  | × 0             | × 2                |

## What is settled, and what is being revised

| What is said                                                         | How firm  | What it rests on                                                                                                                                                                                                                                                                                                                                                                                  | Read in                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Neurons of the preoptic area hold sleep on.                          | Firm      | Many neurons of the ventrolateral preoptic nucleus fire faster in sleep than in wake, and rats with lesions of it on both sides lost about 40 to 50 % of their sleep, with the rest in pieces. They are not all of it: animals that have lost the whole nucleus still sleep, and the parafacial zone and, most likely, the median preoptic nucleus make up for part of the loss.                  | [Arrigoni E, Fuller PM, 2022](https://europepmc.org/article/MED/35328326)                                                                                                                                                                                                   |
| The sleep side and the wake side quiet each other, as a switch does. | Supported | The groups that make histamine, noradrenaline and serotonin inhibit the sleep-promoting nucleus, and it them. The review that says so also says where this model falls short: it leaves out groups that are neither aminergic nor cholinergic, one of its arms needs relays that are not in it, and the change from one state to the other often takes minutes where a switch would take seconds. | [Arrigoni E, Fuller PM, 2022](https://europepmc.org/article/MED/35328326)                                                                                                                                                                                                   |
| Narcolepsy type 1 is the loss of orexin.                             | Firm      | Orexin neurons of the lateral hypothalamus reach the regions that regulate arousal and hold wakefulness steady. Narcolepsy type 1 comes with their loss or silencing, and with orexin in the cerebrospinal fluid under 110 pg/mL. Nothing that was read says what more orexin than a healthy sleeper has does to a night.                                                                         | [Xu Q, Chen Y, Wang T, Zhu Q, Xu J, Zhang L, 2025](https://europepmc.org/article/MED/41375746)                                                                                                                                                                              |
| Adenosine carries sleep pressure.                                    | Supported | Adenosine is widely accepted as a substance of the body’s own that regulates sleep, and caffeine acts as an antagonist at the receptors it binds. A model of the switch does not depend on what carries the pressure, and names adenosine among the candidates; how adenosine reaches the sleep-promoting nucleus is, in a review’s words, a model that remains to be tested.                     | [Reichert CF, Deboer T, Landolt HP, 2022](https://europepmc.org/article/MED/35575450); [Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG, 2010](https://europepmc.org/article/MED/20585613); [Arrigoni E, Fuller PM, 2022](https://europepmc.org/article/MED/35328326) |
| The groups that make noradrenaline and serotonin hold REM sleep off. | Unsettled | Monoamines inhibit REM sleep. Lesions of the nuclei that make them change it relatively little, and the switch into REM sleep is placed in neurons that are neither cholinergic nor monoaminergic.                                                                                                                                                                                                | [Fuller PM, Saper CB, Lu J, 2007](https://europepmc.org/article/MED/17884926)                                                                                                                                                                                               |
| The clock reaches the sleep switch.                                  | Firm      | The drive of the clock is set by light, and goes from the suprachiasmatic nucleus to the sleep-promoting nucleus by way of the dorsomedial hypothalamus. Here the clock is the engine’s own, and light is not something it takes in.                                                                                                                                                              | [Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG, 2010](https://europepmc.org/article/MED/20585613)                                                                                                                                                                   |

## What is not here

A brain has more groups than these five. Those below are named in the sources that were read, and are not in the model:
the five that are here make up for one another, and are made up for by these, more than a level shows.

- **The parafacial zone.** GABA neurons of the medulla that promote sleep, and make up for part of a lost preoptic nucleus. ([Arrigoni E, Fuller PM, 2022](https://europepmc.org/article/MED/35328326).)
- **The median preoptic nucleus.** A second sleep-promoting group of the preoptic area, which most likely does the same. ([Arrigoni E, Fuller PM, 2022](https://europepmc.org/article/MED/35328326).)
- **GABA neurons of the lateral hypothalamus.** Wake-promoting neurons that may be a part of the switch that is neither aminergic nor cholinergic. ([Arrigoni E, Fuller PM, 2022](https://europepmc.org/article/MED/35328326).)
- **The groups that make acetylcholine and dopamine.** Brainstem groups that the long-accepted model of REM sleep was built on. Lesions of them change REM sleep relatively little. ([Fuller PM, Saper CB, Lu J, 2007](https://europepmc.org/article/MED/17884926).)
- **The switch into REM sleep.** GABA neurons of the brainstem that are on in REM sleep and others that are off in it, each quieting the other, with glutamate neurons beside them for the EEG of REM sleep and for its loss of muscle tone. ([Fuller PM, Saper CB, Lu J, 2007](https://europepmc.org/article/MED/17884926).)

## What the model cannot show

- **More than one sleep a day.** In a model of the switch, sleep breaks into several episodes a day, as it does in most other mammals, when sleep pressure builds and clears with a time constant under 16 hours. This engine makes one night in bed, and has no such constant to set: it cannot be asked. ([Phillips AJK, Robinson PA, Kedziora DJ, Abeysuriya RG, 2010](https://europepmc.org/article/MED/20585613).)

## How it is held

`npm run validate -- --suite mechanisms` makes nights of the same sleepers with each group turned down and up, and holds
them to what was read: that every group at its healthy level changes nothing; that a night with no orexin is a night of
narcolepsy at its most severe; that with the preoptic group gone about half of sleep is lost, and not all of it; that less
of adenosine’s signal does what coffee does and more of it what a longer day does; that more of the wake groups holds REM
sleep off; that with no clock a journey costs nothing; and that each group’s figure moves the same way at every step from
none to twice. Its table is in `docs/validation/mechanisms/report.md`, and each target, with its source, in
`tools/validate/targets.json`.
