# Ready to post

Ready to post is the last step of a blockout Design and of a storyboard. It shows each place the piece
posts to, side by side, as people will see it there: the post, with its caption under it. The user
edits a caption in place and presses **Approve and send to <agent>**. That saves each place's files and
captions to `final/<place>/` and sends you a message. Your job is to give the step its captions, then
post what it sends you and answer.

## Give the step its captions

Write `captions.json` in the piece's folder, beside `brief.md`, before you build the round the user
will approve. One caption per place and language:

```json
{
  "account": "fernhillbakery",
  "avatar": "brand/logo.svg",
  "posts": "Thu, Jan 21",
  "places": {
    "facebook-instagram": { "English": "Fresh loaves at 7.\nSourdough, rye and seeded, every morning." },
    "tiktok": { "English": "Fresh loaves at 7, every morning.\n#Bakery #Sourdough" }
  }
}
```

- `account` is the name the post shows. `avatar` is a small square picture, an `.svg`, `.png`,
  `.jpg` or `.webp` of 256 KB or less, in the piece's folder or the repo. `posts` is when it goes
  out, in plain words. Each is optional. With none, the post shows « Your Page » and a plain letter.
  Take them from the brand's own files: the repo holds no brand of its own.
- `places` is keyed by a folder name under `final/`. The studio knows two by look and size:
  `facebook-instagram`, a feed post that takes 4:5, 1:1 and 1.91:1, and `tiktok`, a 9:16 screen.
  Any other key shows as a feed post and takes every size. A film goes to every place.
- A language is a name the user reads, such as `English` or `Filipino`. With two or more, the step
  shows a switch, and each place saves `caption-<language>.md`. With one, it saves `caption.md`.
- A caption is 10 to 25 words, hashtags not counted, with a first line of 10 words or fewer: the
  feed cuts it there. The step warns past either. A link shows as a note: Facebook opens it,
  Instagram does not.

With no `captions.json`, the step shows empty captions for the places the piece's sizes fit, and the
user types them. A round build prints any problem in `captions.json` as a warning.

Build the round again after you change `captions.json`: the page reads it when it is built.

## The message

The press saves the files first, through the studio server: a Design's screens each go to the places
of their size, as PNGs with a zip for a carousel; a storyboard's film, rendered first if the board
changed, goes to every place as `<video>-<variant>.mp4`. It writes the captions as approved into
`captions.json` and `final/<place>/caption*.md`. Then you get a message like this:

```text
Ready to post from the blockout studio.

Image folder: .blockout/morning-bake
Round: round-3 (.blockout/morning-bake/round-3.html)
Ready to post: A-warm (A Warm)
Posts: Thu, Jan 21

### Facebook · Instagram, .blockout/morning-bake/final/facebook-instagram/
Files: .blockout/morning-bake/final/facebook-instagram/A-warm--1-cover.png, …, .blockout/morning-bake/final/facebook-instagram/A-warm.zip
Caption: .blockout/morning-bake/final/facebook-instagram/caption.md
> Fresh loaves at 7.
> Sourdough, rye and seeded, every morning.

Next: use the blockout skill, Ready to post. Post each place's files with its caption, …
```

Do this:

1. Post each place's files with its caption word for word, on the `Posts:` date when there is one.
   Read the caption from its file; do not change it. If you cannot post to a place, do not post a
   changed version: say so in your answer.
2. Answer in one line, with what you posted or when it goes out:

   ```bash
   node <design-loop>/scripts/status.mjs <piece folder> --answered post 'Scheduled both for Thu 9:00.'
   ```

   The step shows « <agent> has it » and your line. It shows « Sent » until then.

The user can press again after editing a caption. Each press is a new message: post the newest.

## With no studio, or for a later round

A message that says the studio was off has saved nothing. Put its captions in `captions.json`, then
save the files and captions yourself:

```bash
node <design-loop>/scripts/post.mjs <piece folder> --round round-3 --variant A-warm
node <design-loop>/scripts/post.mjs .storyboard/<video> --round round-6 --variant A-rounds --film film-final.mp4
```

Without `--captions`, `post.mjs` approves the captions `captions.json` holds. It empties each place's
folder of an earlier round's files first and keeps its captions, so files of a later round never
wipe an approved caption. Nothing else in the skills removes a caption: an Export or Download writes
only the top level of `final/`.
