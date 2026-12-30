# iPhone Duo Bible Study App

**The Bible and Study**

Read and search the Bible on iPhone Duo, folded or unfolded, with or without a connection.

Open it: https://alexanr1.github.io/iphone-duo-bible-study-app/

- **Folded:** one view at a time, with Read, Books, Bible Search and Study at the bottom.
- **Other phones:** study on top and the Bible below, or one at a time. Change it at the bottom of Books.
- **Unfolded:** two equal pages that meet at the crease, with books, search or study on the left and the text on the right.
- **Bible Search:** words match from their start, so `love` also finds `loved`. Use quotes for an exact phrase. Typing `John 3:16` offers a jump to that verse.
- **Study:** choose Google's free Gemma (sign in once through OpenRouter; free GLM 5.3 stands in when Gemma is busy), or Claude or ChatGPT with your own API key. With a key, the free AI is still tried first (up to three quick tries) if you are signed in to it, and your key is used only when it can't answer; untick "Try the free AI first" to skip that. The $ button shows the tokens that key has used on this device with an estimated cost (prices are in `AIS` in `app.js`), beside a link to that company's billing page. Tap verses to highlight them, then Ask AI. Type any other question in the box at the bottom. Scripture references in answers open in the Bible beside them. Sign-ins and keys are kept only in that visitor's browser storage, never in this repository.
- **Offline:** in Safari, tap Share, then Add to Home Screen. Open it from there once while online.

## Changing it

The site is plain HTML, CSS and JavaScript with no build step. After changing an app file, set the version in three places so installed copies update: the cover and the book panel in `index.html`, and `APP` in `sw.js`. Versions are the date plus a count for that day, such as `2026.12.29.1`; the count goes up with each update and starts again at 1 on a new day. Raise `DATA` if a Bible text changes.

## Bible text

King James Version (1769 text) and American Standard Version (1901), repackaged from https://github.com/midvash/bible-data. Both are in the public domain in the United States.

New American Standard Bible®, © The Lockman Foundation. All rights reserved. Holy Bible, New International Version®, NIV®, © Biblica, Inc.® All rights reserved worldwide.

This is a personal project and is not affiliated with Apple.
