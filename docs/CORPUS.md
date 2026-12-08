# Corpus and ingestion

The starter dataset contains 153 passages with stable IDs, reviewed theme tags, edition data, and source links. Book metadata is stored in MongoDB and joined into the source object returned by the API.

| Book | Public-domain English edition | Starter data |
| --- | --- | --- |
| Bhagavad Gita | Annie Besant, *The Lord’s Song*, fourth edition (1907), scan-backed Wikisource transcription | 60 verses across eight discourses, with Sanskrit where transcribed |
| Dhammapada | F. Max Müller, *Sacred Books of the East*, vol. X part I (1881), Project Gutenberg eBook 2017 | 75 verses or verse ranges with Müller’s continuous numbering |
| Tao Te Ching | James Legge, *Sacred Books of the East*, vol. XXXIX (1891), Project Gutenberg eBook 216 | 18 full chapter selections with Legge’s paragraph numbers |

Sources: [Besant edition](https://en.wikisource.org/wiki/Bhagavad-Gita_%28Besant_4th%29) · [Müller edition](https://www.gutenberg.org/ebooks/2017) · [Legge edition](https://www.gutenberg.org/ebooks/216)

The import retains the wording of these editions. It removes publisher boilerplate, verse/chapter labels that are stored as metadata, and Gita footnote markers. Whitespace is normalized in the Gita and Dhammapada. The Tao Te Ching retains paragraph and poetry line breaks. The English translations are marked public domain in the United States. Validate the applicable rights for any additional edition and deployment jurisdiction.

The landing page uses Shitao’s *Landscape Painted on the Double Ninth Festival*, 1705, from The Met Open Access collection, CC0. [The Met object record](https://www.metmuseum.org/art/collection/search/49183)

## Seed and regenerate

```sh
npm run seed
npm run seed -- --embed
npm run index:atlas
```

The ordinary seed is safe to rerun and preserves existing book settings and passage metadata. CLI embedding requires your configured provider and Atlas vector indexing requires an Atlas database with search index permissions. The service stores the embedding model, dimensions, and input format version together. Changing the version will re-embed rows when requested.

`server/scripts/import-starter.js` is the source-preparation script. To reproduce the committed JSON, download the following public transcriptions to one directory, then run `node server/scripts/import-starter.js <directory>`. Ensure the selected records still match the cited editions and recheck the chapter boundaries if the publisher changes its transcription.

- `gita-<chapter>.html` for chapters 2, 3, 4, 5, 6, 12, 16, and 18, from the edition’s linked `Discourse_<chapter>` pages
- `dhammapada.txt` from [Project Gutenberg’s UTF-8 transcription](https://www.gutenberg.org/cache/epub/2017/pg2017.txt)
- `tao.txt` from [Project Gutenberg’s UTF-8 transcription](https://www.gutenberg.org/cache/epub/216/pg216.txt)

## Add an edition

1. In Administration, create an inactive book with author, translator, edition, tradition, description, source URL, language, and rights.
2. Upload a UTF-8 JSON file with an array of up to 250 passage objects. Review the preview and confirm publication rights. Only the structured JSON format is accepted.
3. Queue ingestion and review the job status and indexed passages. If Gemini is configured, request embeddings in the upload job or use **Generate embeddings** later.
4. Activate the book once its passages and edition have been reviewed.

A minimal record from the verified source:

```json
[
  {
    "chapter": 6,
    "verse": "81",
    "section": "The Wise Man (Pandita)",
    "translatedText": "As a solid rock is not shaken by the wind, wise people falter not amidst blame and praise.",
    "themes": ["equanimity", "fear_of_failure"],
    "sourceUrl": "https://www.gutenberg.org/ebooks/2017"
  }
]
```

For a whole chapter set `verse` to `null`. A combined verse locator can use an en dash such as `"58–59"`. The optional `originalText` is reserved for wording transcribed from a source edition in the original language. An upload can add indexing metadata to a passage, but different wording at an existing reference needs a separately identified edition. The worker resumes jobs interrupted by a restart after their leases expire. A failed embedding job can be resubmitted and skips embeddings already generated for the current version.
