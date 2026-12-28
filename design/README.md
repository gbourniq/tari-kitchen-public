# design/ — what the app is, and how it is built

*Written for this public copy, as of release 7. Where a document and the code differ, the code is what runs.*

| File | What it holds | Read it for |
|---|---|---|
| [product.md](product.md) | what the site does, feature by feature, the principles behind it, what was left out | what is this? |
| [architecture.md](architecture.md) | the pieces, the data model, one chat turn from end to end, photos, limits, the nightly export, deploys | how does it work? |
| [decisions.md](decisions.md) | each engineering decision by subject: why, and what was refused or dropped | why is it like this? |
| [conversation.md](conversation.md) | the chat's voice and its situations, in French: what the agent does, and must never do | how should the agent behave? |
| [look.md](look.md) | the looks that were compared, the one chosen, and the rules no look may break | how should it look? |
| [look/](look/) | screenshots of the looks and of the chat's screens, with made-up content | |

A comment in the code may say « §N », « v2.N » or « finding N »: that is the number of a section, a ruling or a review
in the private working copy. It says only that the rule was settled; what it settled is in the comment and in
`decisions.md`.
