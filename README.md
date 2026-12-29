# iPhone Duo Bible Study App

**The Bible and Study**

Read and search the Bible on iPhone Duo, folded or unfolded, with or without a connection.

Open it: https://alexanr1.github.io/iphone-duo-bible-study-app/

- **Folded:** one view at a time, with Read, Books, Search and Study at the bottom.
- **Other phones:** study on top and the Bible below, or one at a time. Change it at the bottom of Books.
- **Unfolded:** two equal pages that meet at the crease, with books, search or study on the left and the text on the right.
- **Search:** words match from their start, so `love` also finds `loved`. Use quotes for an exact phrase. Typing `John 3:16` offers a jump to that verse.
- **Study:** tap verses to highlight them, then send them with the study prompt to Claude or ChatGPT. Type a follow-up question to ask more about the same verses. Each opens separately with your own account. The prompt is also copied, in case the message box is empty.
- **Offline:** in Safari, tap Share, then Add to Home Screen. Open it from there once while online.

## Changing it

The site is plain HTML, CSS and JavaScript with no build step. After changing an app file, raise the `APP` number in `sw.js` and the version shown in `index.html` so installed copies update. Raise `DATA` if a Bible text changes.

## Bible text

King James Version (1769 text) and American Standard Version (1901), repackaged from https://github.com/midvash/bible-data. Both are in the public domain in the United States.

New American Standard Bible®, © The Lockman Foundation. All rights reserved. Holy Bible, New International Version®, NIV®, © Biblica, Inc.® All rights reserved worldwide.

This is a personal project and is not affiliated with Apple.
