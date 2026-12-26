(() => {
  const $ = (selector) => document.querySelector(selector);
  const dialog = $("#setup-dialog");
  const errorBox = $("#dialog-error");
  const actions = $("#dialog-actions");
  const signalArea = $("#signal-area");
  const signalCode = $("#signal-code");
  const signalLabel = $("#signal-label");
  const signalHint = $("#signal-hint");
  const signalSubmit = $("#signal-submit");
  const signalCopy = $("#signal-copy");
  const localVideo = $("#local-video");
  const remoteVideo = $("#remote-video");
  const stage = $("#video-stage");
  const localPlaceholder = $("#local-placeholder");
  const emptyState = $("#empty-state");
  const toast = $("#toast");
  const state = {
    name: localStorage.getItem("gather-name") || "",
    localStream: null,
    peer: null,
    micEnabled: false,
    cameraEnabled: false,
    screenTrack: null,
    cameraTrack: null,
    mode: null,
    toastTimer: null
  };

  const rtcConfig = {
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
  };

  function initials(name) {
    return (name.trim().charAt(0) || "G").toUpperCase();
  }

  function updateName(name) {
    state.name = name.trim() || "Guest";
    localStorage.setItem("gather-name", state.name);
    $("#local-name").textContent = state.name === "Guest" ? "You" : state.name;
    $("#local-initials").textContent = initials(state.name);
    $("#profile-button").textContent = initials(state.name);
    $("#remote-name").textContent = state.name;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.textContent = "";
    errorBox.hidden = true;
  }

  function setSignalView({ label, hint, submit, copy = false, code = "", readOnly = false }) {
    actions.hidden = true;
    signalArea.hidden = false;
    signalLabel.textContent = label;
    signalHint.textContent = hint;
    signalSubmit.textContent = submit;
    signalCode.value = code;
    signalCode.readOnly = readOnly;
    signalCopy.hidden = !copy;
    $(".signal-actions").classList.toggle("has-copy", copy);
    clearError();
  }

  function showDialog() {
    if (!dialog.open) dialog.showModal();
  }

  function waitForIceGathering(peer) {
    if (peer.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        peer.removeEventListener("icegatheringstatechange", onStateChange);
        reject(new Error("Could not prepare your connection. Please try again."));
      }, 20000);
      function onStateChange() {
        if (peer.iceGatheringState === "complete") {
          clearTimeout(timeout);
          peer.removeEventListener("icegatheringstatechange", onStateChange);
          resolve();
        }
      }
      peer.addEventListener("icegatheringstatechange", onStateChange);
    });
  }

  function encodeDescription(description) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(description))));
  }

  function decodeDescription(code) {
    try {
      const parsed = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
      if (!parsed || typeof parsed.sdp !== "string" || !["offer", "answer"].includes(parsed.type)) {
        throw new Error();
      }
      return parsed;
    } catch {
      throw new Error("That invite code doesn't look right. Check that you copied the whole code.");
    }
  }

  async function ensureMedia() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser can't access your camera. Open the site over HTTPS in a current browser.");
    }
    if (!state.localStream) {
      try {
        state.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      } catch (error) {
        if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
          throw new Error("Camera and microphone access was denied. Allow access in your browser settings, then try again.");
        }
        if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
          throw new Error("No camera or microphone was found. Connect a device and try again.");
        }
        throw new Error(`Couldn't start your camera and microphone: ${error.message || "device error"}`);
      }
      localVideo.srcObject = state.localStream;
      state.cameraTrack = state.localStream.getVideoTracks()[0] || null;
      state.localStream.getAudioTracks().forEach((track) => { track.enabled = false; });
      state.localStream.getVideoTracks().forEach((track) => { track.enabled = true; });
      state.micEnabled = false;
      state.cameraEnabled = Boolean(state.cameraTrack);
      updateMediaControls();
      localPlaceholder.hidden = Boolean(state.cameraTrack);
    }
  }

  function createPeer() {
    if (state.peer) state.peer.close();
    const peer = new RTCPeerConnection(rtcConfig);
    state.peer = peer;
    $("#join-label").textContent = "End call";
    $(".join-button-icon").textContent = "×";
    const stream = state.localStream || new MediaStream();
    const audioTrack = state.localStream?.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = state.micEnabled;
      peer.addTrack(audioTrack, stream);
    } else {
      peer.addTransceiver("audio", { direction: "sendrecv" });
    }
    if (state.cameraTrack) {
      state.cameraTrack.enabled = state.cameraEnabled;
      peer.addTrack(state.cameraTrack, stream);
    } else {
      peer.addTransceiver("video", { direction: "sendrecv" });
    }
    peer.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteStream) remoteVideo.srcObject = remoteStream;
      stage.classList.add("connected");
      $("#remote-label").hidden = false;
      $("#stage-status-text").textContent = "Connected, just you two";
      $("#room-subtitle").textContent = "A quiet place for a good conversation";
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") {
        $("#stage-status-text").textContent = "Connected, just you two";
      } else if (peer.connectionState === "failed") {
        showError("Connection failed. This network may need a TURN relay; try a different network.");
        dialog.showModal();
      } else if (peer.connectionState === "disconnected") {
        $("#stage-status-text").textContent = "Connection interrupted";
      } else if (peer.connectionState === "closed") {
        $("#stage-status-text").textContent = "Call ended";
      }
    };
    return peer;
  }

  function updateMediaControls() {
    const mic = $("#mic-toggle");
    const camera = $("#camera-toggle");
    const share = $("#share-toggle");
    mic.setAttribute("aria-pressed", String(state.micEnabled));
    mic.title = state.micEnabled ? "Mute microphone" : "Turn microphone on";
    mic.querySelector(".control-label").textContent = state.micEnabled ? "Mute" : "Unmute";
    camera.setAttribute("aria-pressed", String(state.cameraEnabled));
    camera.title = state.cameraEnabled ? "Turn camera off" : "Turn camera on";
    camera.querySelector(".control-label").textContent = state.cameraEnabled ? "Camera on" : "Camera";
    share.setAttribute("aria-pressed", String(Boolean(state.screenTrack)));
    share.title = state.screenTrack ? "Stop sharing your screen" : "Share your screen";
    share.querySelector(".control-label").textContent = state.screenTrack ? "Stop share" : "Share";
    $("#local-muted").hidden = state.micEnabled;
    localPlaceholder.hidden = Boolean(state.cameraTrack && state.cameraEnabled);
  }

  async function createCall() {
    clearError();
    signalSubmit.disabled = true;
    try {
      await ensureMedia();
      const peer = createPeer();
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await waitForIceGathering(peer);
      setSignalView({
        label: "YOUR INVITE CODE",
        hint: "Send this code to your guest. Keep this page open, then paste their reply code here.",
        submit: "I sent it — enter reply ↗",
        copy: true,
        code: encodeDescription(peer.localDescription),
        readOnly: true
      });
      state.mode = "host-offer";
      showDialog();
      signalCode.focus();
    } catch (error) {
      showError(error.message);
    } finally {
      signalSubmit.disabled = false;
    }
  }

  async function joinCall() {
    clearError();
    signalSubmit.disabled = true;
    try {
      const offer = decodeDescription(signalCode.value);
      if (offer.type !== "offer") throw new Error("This isn't a host invite code. Ask your host for their offer code.");
      await ensureMedia();
      const peer = createPeer();
      await peer.setRemoteDescription(offer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await waitForIceGathering(peer);
      setSignalView({
        label: "YOUR REPLY CODE",
        hint: "Send this reply code back to the person who invited you. Leave this page open while they connect.",
        submit: "Done",
        copy: true,
        code: encodeDescription(peer.localDescription),
        readOnly: true
      });
      state.mode = "guest";
      showDialog();
    } catch (error) {
      showError(error.message);
    } finally {
      signalSubmit.disabled = false;
    }
  }

  async function acceptAnswer() {
    clearError();
    try {
      const answer = decodeDescription(signalCode.value);
      if (answer.type !== "answer") throw new Error("This isn't a reply code. Ask your guest to send their reply code.");
      if (!state.peer) throw new Error("Your call has expired. Start a new call and share the new invite code.");
      await state.peer.setRemoteDescription(answer);
      dialog.close();
      showToast("Connecting your guest…");
    } catch (error) {
      showError(error.message);
    }
  }

  async function toggleMic() {
    try {
      await ensureMedia();
      state.micEnabled = !state.micEnabled;
      state.localStream.getAudioTracks().forEach((track) => { track.enabled = state.micEnabled; });
      updateMediaControls();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function toggleCamera() {
    try {
      await ensureMedia();
      state.cameraEnabled = !state.cameraEnabled;
      if (state.cameraTrack) state.cameraTrack.enabled = state.cameraEnabled;
      updateMediaControls();
    } catch (error) {
      showToast(error.message);
    }
  }

  async function toggleScreenShare() {
    if (state.screenTrack) {
      await stopScreenShare();
      return;
    }
    if (!state.peer) {
      showToast("Start or join a call before sharing your screen.");
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast("Screen sharing isn't supported in this browser.");
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = displayStream.getVideoTracks()[0];
      const sender = state.peer.getSenders().find((item) => item.track?.kind === "video") ||
        state.peer.getTransceivers().find((item) => item.receiver.track.kind === "video")?.sender;
      if (!sender) throw new Error("Couldn't find a video connection for screen sharing.");
      await sender.replaceTrack(track);
      state.screenTrack = track;
      track.onended = () => { stopScreenShare(); };
      localVideo.srcObject = displayStream;
      localPlaceholder.hidden = true;
      updateMediaControls();
      showToast("You're sharing your screen.");
    } catch (error) {
      if (error.name === "NotAllowedError") return;
      showToast(`Couldn't share your screen: ${error.message}`);
    }
  }

  async function stopScreenShare() {
    if (!state.screenTrack) return;
    const track = state.screenTrack;
    state.screenTrack = null;
    track.onended = null;
    track.stop();
    const sender = state.peer?.getSenders().find((item) => item.track?.kind === "video") ||
      state.peer?.getTransceivers().find((item) => item.receiver.track.kind === "video")?.sender;
    if (sender) await sender.replaceTrack(state.cameraEnabled ? state.cameraTrack : null);
    localVideo.srcObject = state.localStream;
    updateMediaControls();
    showToast("Screen sharing stopped.");
  }

  function endCall() {
    if (state.peer) state.peer.close();
    state.peer = null;
    if (state.localStream) state.localStream.getTracks().forEach((track) => track.stop());
    state.localStream = null;
    state.cameraTrack = null;
    state.cameraEnabled = false;
    state.micEnabled = false;
    state.screenTrack = null;
    localVideo.srcObject = null;
    remoteVideo.srcObject = null;
    stage.classList.remove("connected");
    $("#remote-label").hidden = true;
    $("#stage-status-text").textContent = "Waiting for someone to join";
    $("#join-label").textContent = "Start a call";
    $(".join-button-icon").textContent = "↗";
    updateMediaControls();
    showToast("Call ended.");
  }

  async function copyText(text, successMessage) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMessage);
    } catch {
      showError("Clipboard access isn't available. Select and copy the code manually.");
      signalCode.focus();
      signalCode.select();
    }
  }

  function beginSetup() {
    clearError();
    actions.hidden = false;
    signalArea.hidden = true;
    $("#name-input").value = state.name;
    $("#dialog-copy").textContent = "Choose how you want to connect. Your browser will ask before turning on your camera or microphone.";
    showDialog();
  }

  $("#start-call").addEventListener("click", () => {
    if (state.peer) endCall();
    else beginSetup();
  });
  $("#invite-button").addEventListener("click", beginSetup);
  $("#copy-link").addEventListener("click", () => {
    if (state.peer?.localDescription) {
      copyText(encodeDescription(state.peer.localDescription), "Invite code copied. Send it to your guest.");
    } else {
      beginSetup();
    }
  });
  $("#profile-button").addEventListener("click", () => {
    beginSetup();
    $("#name-input").focus();
  });
  $("#create-room").addEventListener("click", async () => {
    updateName($("#name-input").value);
    await createCall();
  });
  $("#join-room").addEventListener("click", () => {
    updateName($("#name-input").value);
    setSignalView({
      label: "HOST INVITE CODE",
      hint: "Paste the code your host sent you. You’ll get a reply code to send back.",
      submit: "Join the call ↗"
    });
    state.mode = "joining";
    signalCode.focus();
  });
  signalSubmit.addEventListener("click", async () => {
    if (state.mode === "host-offer") {
      state.mode = "host-answer";
      setSignalView({
        label: "GUEST REPLY CODE",
        hint: "Paste the reply code your guest sent you to connect the call.",
        submit: "Connect my guest ↗"
      });
      signalCode.focus();
    } else if (state.mode === "host-answer") {
      await acceptAnswer();
    } else if (state.mode === "joining") {
      await joinCall();
    } else if (state.mode === "guest") {
      dialog.close();
      showToast("Waiting for your host to connect…");
    }
  });
  signalCopy.addEventListener("click", () => copyText(signalCode.value, "Code copied to clipboard."));
  $("#mic-toggle").addEventListener("click", toggleMic);
  $("#camera-toggle").addEventListener("click", toggleCamera);
  $("#share-toggle").addEventListener("click", toggleScreenShare);

  const today = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  $("#today-label").textContent = today;
  updateName(state.name || "Guest");
})();
