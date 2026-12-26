# Gather

Gather is a standalone, no-build video calling site for GitHub Pages. It uses browser WebRTC for one-to-one audio, video, and screen sharing.

## Publish with GitHub Pages

1. Push these files to the `main` branch of a GitHub repository.
2. In the repository, open **Settings → Pages** and choose **GitHub Actions** as the build and deployment source.
3. The included Pages workflow publishes the site after each push to `main`. Your site will be available at `https://<owner>.github.io/<repository>/`.

The site must be opened over HTTPS (GitHub Pages does this automatically) for camera, microphone, and screen-sharing permissions to work.

## Start a call

1. Open the published site and choose **Start a call**. Allow camera and microphone access when prompted.
2. Copy the invite code and send it to the other person. They open the same site, choose **I have an invite code**, and paste it.
3. They send their reply code back to you. Paste it into the original call page to connect.
4. Once connected, use the microphone, camera, and screen-share controls. Only share a screen after starting or joining a call.

Invite codes carry the WebRTC connection details and network candidates. Share them only with the intended participant. Both people need to keep their call page open while connecting.

## Limits

GitHub Pages serves static files; it does not provide call signaling or relay servers. This site exchanges WebRTC offer/answer codes manually and uses a public STUN server to discover direct network paths. Some restrictive networks require a TURN relay, which this static demo does not include. It supports one-to-one calls, not group calls. For smoother invitations, better connectivity, or larger calls, connect the app to a signaling service and a TURN provider.
