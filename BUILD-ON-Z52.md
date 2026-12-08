# Build on Z52: The Fixed Point of the Mongolian Script

*An open article to my users, to the builders who make our tools, and to my fellow researchers — by Chuck Namujila, 8 December 2026*

*Live version: https://zmongol.com/build-on-z52/*

I have spent years building tools for the traditional Mongolian script, and I have reached a conclusion I want to state plainly, because everything I build from now on stands on it:

**Store in Z52. Train on Z52. Map to every other standard at the edge — never the other way round.**

This article explains why, and asks for your understanding and support.

## One script, three platforms, no common ground

The Mongolian script is one of the oldest writing systems still in daily use — and one of the most fragmented in the digital world.

On **Windows**, the script means one font: **Mongolian Baiti**, Microsoft's default. For a generation of readers, Baiti is simply what Mongolian looks like on a screen. On **iOS and macOS**, Apple ships exactly one Mongolian font, **Noto Sans Mongolian**, whose shaping differs in ways a reader can see; some control characters the Windows world relies on are not supported at all. On **Android**, the font depends on the phone maker, and the script's presence ranges from acceptable to absent.

So the "same" Mongolian text is, in practice, three different visual languages — and a document that is perfect on one platform can arrive broken on another.

## Two encodings, and neither can absorb the other

Beneath the fonts lies the deeper split. The encoding implemented and popularised by **Menksoft** — the Menk world — became the working standard of Inner Mongolia's digital life; the platforms where Mongolians actually write, WeChat and Facebook among them, live on that side. Against it stands **UTN57**, Unicode Technical Note #57, a disciplined interpretation of China's national standard GB/T 25914-2023: rigorous, predictable, and late. The users and the documents were already somewhere else.

One camp has the people. The other has the rulebook. A text written in one can be mangled in the other — the letters are the same, the codes beneath them are not — and every writer pays the tax: worksheets that print wrong on a parent's phone, notices that degrade across platforms, publishers keeping parallel copies of the same book, and users quietly concluding that their own script "doesn't work on computers."

## The champions multiply — and every one is fragile

Nor does the field lack authorities. In **Mongolia**, the state's revival of the script leans on Baiti as its public face — Mongolia has published no encoding specification of its own. **Khumuun Bicig**, the state news agency's traditional-script newspaper, writes in a very old classical style. **Bolorsoft** promotes an encoding model of its own. Each effort is serious; each is fragile. A government programme lasts as long as a policy. A newspaper's house style reaches only its readers. A company's standard lives and dies with the company. None commands the whole field, so every new champion adds one more camp instead of settling the layout.

## No standard is final

And UTN57 will not be the final word either — nor should we wish it to be. It is already at its fourth version. The national standard behind it will be revised in its turn. This is not speculation: as these words are written, a 2026 proposal before the Unicode Technical Committee would remove 12 Mongolian variant forms and add 171 more. New devices, new loanwords and new rendering engines will raise new questions, and a new professor will sit down, as every generation has, to improve the work of the last. That is not a failure of any standard. It is the normal life of a living script. A dead script can have a final encoding. A living one cannot.

This is the fact our tools must be designed around: **every standard our readers see will change. The layer underneath must not.**

## The proposal: one fixed point

Z52 is a code for the Mongolian script built to be finished — one code for each letter-form, no variation-selector weather, and a commitment that it will not change in the future. It does not ask any reader to abandon Baiti or Noto, Menk or UTN57. It does not compete for the screen at all. It sits underneath, as the master layer:

- **Store in Z52.** Books, dictionaries, archives and corpora kept in Z52 never need re-encoding when a display standard is revised.
- **Train on Z52.** Conversion tables and models learned against a fixed code stay valid. When a target standard changes, only the final mapping changes.
- **Map at the edge.** Deliver each reader their own standard at the moment of sending: Menk for the platforms that read Menk, UTN57 where the national standard rules, and the next standard — whatever it is — by adding one mapping table, not by migrating a library.

Let the professors revise. Let the platforms ship their fonts. A library stored in Z52 greets every new standard with a mapping, not a migration.

## One word, one record: the data argument

There is a second argument, quieter than the first, and for anyone who manages data it may be the stronger one.

In the Unicode encodings, a single Mongolian word can exist as several different code strings. The notorious case is the vowel pair **/ɔ/** and **/ʊ/** — the letters ᠣ (o) and ᠤ (u) — whose variant forms let the same word be written multiple ways at the code level while looking identical on the page. Regional speech makes it worse: Mongolian people from different regions genuinely write some words differently, each accent faithful to its own ear. In a multi-code system, every one of those writings becomes its own record.

Databases inherit the mess. Search misses what it should find, because the search string and the stored string differ invisibly. The same word appears five times in a dictionary under five code spellings. Word counts, frequency lists and statistics quietly lie — you cannot count what you cannot match. Data quality dies not with a crash but with duplicates.

Z52 was designed against exactly this. It **unifies the variant codes into one canonical code** for each word-form. Input stays forgiving: a user types the word their region's way — types it, by another region's lights, "wrongly" — and it is stored as the one correct form. Search then works, because there is only one thing to find. Deduplication is not a cleaning project; it is how the data is born.

Data managers have known this rule forever: **tolerant input, strict storage**. Z52 is that rule, applied to a script.

## Letters, not sounds

One boundary deserves to be stated, because it keeps Z52 small enough to stay finished: **Z52 encodes letters, not sounds.** It does not carry pronunciation, and it is not meant to. How a word sounds — in this region or that one, in this generation or the next — is real knowledge, but it belongs to the layer above the text: to dictionaries that record it and to text-to-speech systems that speak it. Let TTS do that part. Every concern loaded into an encoding becomes a reason the encoding must change later; sound shifts with every accent and every decade, while the written letter endures. A code that refuses to carry sound is a code that can keep its promise never to change.

## Fit for training: built for the data-science age

Everything above was true before artificial intelligence. AI makes it urgent.

A language model learns the world as tokens. If one word reaches the model as five different code strings, the model learns five fragments instead of one word — the vocabulary swells with duplicates, and every form is trained on a fifth of the evidence. Rich languages can survive that waste. Mongolian cannot: it is a low-resource language, its digital corpora are small and precious, and fragmentation is the difference between a corpus that teaches a model the language and a corpus that teaches it noise.

Z52 is designed the other way. One canonical code per word-form means a compact, honest vocabulary in which every occurrence of a word counts toward the same token. A code that never changes means a dataset that never expires: a corpus built on Z52 this year is still valid training data in twenty years, untouched by every standards revision in between — while corpora stored in a display encoding must be re-encoded, re-checked and partly rebuilt each time that encoding moves. And because the mappings from Z52 to Menk, to UTN57 and to whatever follows are deterministic, one Z52 master corpus can generate training data in any target encoding on demand.

The workloads of the next decades — language models for Mongolian, OCR over its printed heritage, speech recognition across its regional accents, machine translation to and from it — all eat data, and all of them reward exactly the qualities Z52 was built for: canonical, stable, countable. Z52 is not only a storage decision for today's tools. It is aimed at the data-science world, and it is looking at the future.

## What I am asking

**Users** — nothing changes for you, except that your text stops breaking. Keep your font, keep your platform, keep your habits. Only know that when a tool is built on Z52, your words are stored in a code that will still mean the same thing in thirty years.

**Builders** — build on Z52. Make it your storage and interchange layer, and generate Menk, UTN57 or any future standard at output. You will stop re-encoding your past every time a standard is revised, and your tools will speak to each other through the one layer that never moves.

**Fellow researchers** — test this claim as hard as you can. Z52 is published and open; its specification, its mappings and its converter are there to be examined, criticised and improved at the edges. What I ask is that criticism aim at making the bridge stronger — because the alternative is another decade of camps.

The Mongolian script survived eight centuries of paper, empires rising and falling around it. It will survive the encoding wars too. But survival is not enough — our grandparents' script should *work*, on every screen, for every reader, in whichever standard their world demands. That takes a fixed point to stand on.

Build on Z52.
