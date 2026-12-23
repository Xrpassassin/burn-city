# Make BURN City private without interrupting Fly releases

Production currently runs a copy downloaded by `/data/boot.sh`. That boot script pulls an
anonymous GitHub archive and keeps a last-good copy on the Fly volume. Changing GitHub
visibility first would strand new releases. A merge is not a deployment guarantee.

## Rehearsal 1: no Fly access required

The **Fly image release rehearsal** workflow's image-smoke job builds the game from the
checked-out commit, then starts it without network access or credentials. Its scratch
data mount intentionally contains a failing legacy boot script. The smoke test requires
the exact source SHA, a healthy server, dry-run mode, no shop or sign-in, and a closed
Wallet City report. Nothing here modifies the production app or its volume.

## Rehearsal 2: isolated Fly preview

1. Owner provisions a dedicated Fly app named `burn-city-image-release-preview` (verify the
   app belongs to the owner's Fly organization first). Do not reuse the Homefront preview
   or the production app. Approve its costs before provisioning.
2. For this app only, create a short-lived app-scoped deploy token using the
   [Fly token documentation](https://fly.io/docs/security/tokens/). Store it as
   `FLY_IMAGE_RELEASE_PREVIEW_API_TOKEN` in the trusted operator's temporary local
   environment, not chat, workflow secrets, command output, or source. GitHub CI never
   gets the token. Do not use a production or Fly organization token here.
3. Once **Fly image release rehearsal** passes, run
   `scripts/deploy-image-release-preview.sh` from a clean, reviewed checkout. Confirm
   `/api/deploy-version` reports `source: image-release` and the exact commit, then
   check `/health` and `/api/status`. No production data, tokens, or financial jobs
   are needed.
4. Record the preview image's immutable digest. Deploy a second reviewed commit, then
   roll back to the recorded image and require the previous SHA and healthy checks.
   Revoke the preview token or remove the preview once rehearsals are done.

## Production handoff checklist (not activated by this PR)

- Confirm a fresh Fly Volume snapshot plus an application-consistent backup and a verified
  restore plan. Preserve the existing Machine's mount, application secrets, memory/CPU,
  network, and production feature settings. Inspect whether the Machine's configuration
  overrides the image command with `sh /data/boot.sh`; changing the image default cannot
  override a Machine-specific command.
- Inventory Hark's and other collaborators' access, the active GitHub plan and Actions quota,
  and review rules. GitHub's [deployment environment rules](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
  change with repository visibility and plan. Do not move a production deploy token to an
  unprotected Actions secret. If required reviewer rules won't survive, use a trusted
  operator's out-of-band, app-scoped deployment instead.
- Update the recovery workflow and Estates production checks to recognize the authenticated
  `image-release` source with the exact expected SHA. Audit every live operator's reference
  to `/data/gh/cur`: the old folder may still exist but will no longer be the running release.
  Add the specific audited operator scripts to the image if needed (the current Dockerfile
  copies only web and server source). Keep approval, payout and wallet boundaries unchanged.
  These checks are intentionally unchanged during the preview.
- Rehearse release and rollback before doing a controlled production cutover. Deploy the same
  already-live commit as a reviewed image first, using the existing volume and `BURN_IMAGE_RELEASE=1`.
  Keep the previous Fly image, command and data snapshot ready. Restarting a single Machine
  can disconnect active players, so use a quiet window. Verify the source and commit,
  health, guest play, Wallet City signed-out denial, and safe read-only Estates status; do not
  exercise real purchases or payouts.
- Prove a new production merge and a rollback work using authenticated deployment, not
  public GitHub downloads. Only then change the repository visibility. Verify GitHub and
  collaborator access and one more production release after the change. The old boot
  depends on the public repo and is not the long-term rollback after the visibility flip;
  retain the last healthy image in Fly instead.
