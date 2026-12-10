# Notes for coding agents

## Screenshots in pull requests

Every pull request that changes something a user sees gets screenshots in its description.

- **What to show:** each screen or dialog the change adds or alters, at 375px wide (device scale 2). Add a desktop shot only when the desktop layout differs in a way that matters.
- **Test data only.** The repo is public, so never real herd, goat or finance data. Use a throwaway herd on the local Supabase: a temporary Playwright spec in `e2e/` using the `herd` fixture from `e2e/fixtures.ts` is the easiest way. Delete the spec afterwards; don't commit it.
- **Where they go:** the `pr-assets` branch, in a folder named for the PR (`pr-16/`). It's an orphan branch, with no history shared with `main`, so screenshots never land in the app. Add files without checking it out:

  ```bash
  git fetch origin pr-assets
  export GIT_INDEX_FILE="$TMPDIR/pr-assets.index"
  git read-tree FETCH_HEAD
  git update-index --add --cacheinfo "100644,$(git hash-object -w shot.png),pr-16/shot.png"
  commit=$(git commit-tree "$(git write-tree)" -p FETCH_HEAD -m "Screenshots for PR 16")
  git push origin "$commit:refs/heads/pr-assets"
  rm "$GIT_INDEX_FILE"; unset GIT_INDEX_FILE
  ```

- **In the PR description:** a "Screenshots" section before "Testing", with images two to a row in a table, each `<img src="…" width="280" alt="…">` with alt text saying what it shows. Link them as `https://raw.githubusercontent.com/paulgrock/milk-manager/pr-assets/pr-16/shot.png`.
- **Replacing a screenshot:** overwrite the file at the same path, then add `?v=2` (and so on) to its URL in the description so GitHub's image cache shows the new one.
- **Motion:** record with Playwright and turn it into a short GIF with `ffmpeg`. GitHub only plays real video uploaded through its own comment box.
- **Don't delete old screenshots.** Merged pull requests keep linking to them. The exception is anything showing real data: then rebuild the branch without it and force-push, since deleting the file alone leaves it in the branch's history.
