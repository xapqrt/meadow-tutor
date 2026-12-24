# Voice STT Lexicons (`voice/lexicon/`)

Compact frequency and glossary files used for **low-confidence post-correction** and spelling canonicalization in `voice/lexicon_correct.py` (~694 KB total on disk).

## Files & Licences

| File | Entries | Size | Source | Licence |
|---|---:|---:|---|---|
| `hinglish_freq.tsv` | 15,000 | 185 KB | Google Research **Dakshina Dataset v1.0** (Hindi romanized sentences, `lexicon_mapping`, and `token_alignment`) via HF parquet mirror + curated conversational Hinglish tutor words | **CC BY-SA 4.0** |
| `hinglish_bigrams.tsv` | 15,173 | 190 KB | Derived from Dakshina v1.0 Hindi romanized sentences + conversational Hinglish tutor bigrams | **CC BY-SA 4.0** |
| `en_freq.tsv` | 24,747 | 314 KB | Extracted from [`wordfreq`](https://github.com/rspeer/wordfreq) 3.1.1 (`top_n_list('en', 25000)`, Zipf ≥ 2.2) | Code: Apache-2.0; Data: **CC BY-SA 4.0** |
| `jee_glossary.tsv` | ~90 | 5 KB | Hand-crafted JEE Chemistry/Physics/Maths terms and spoken-symbol aliases | Project licence |

## Source URLs

- Dakshina v1.0 (official): <https://github.com/google-research-datasets/dakshina>
- Dakshina Hindi parquet mirror (4.97 MB download): <https://huggingface.co/datasets/Anvesh-Lankala/Copy_Dakshina_Google_research_dataset/resolve/main/data/hi-00000-of-00001.parquet>
- `wordfreq`: <https://github.com/rspeer/wordfreq>

## Rebuilding

```bash
curl -sL "https://huggingface.co/datasets/Anvesh-Lankala/Copy_Dakshina_Google_research_dataset/resolve/main/data/hi-00000-of-00001.parquet" -o /tmp/dakshina_hi.parquet
~/.local/bin/uv run --with pyarrow python voice/lexicon/build_lexicons.py --hi-only /tmp/dakshina_hi.parquet
voice/.venv/bin/python voice/lexicon/build_lexicons.py --en-only
```
