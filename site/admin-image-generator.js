(function () {
  const form = document.getElementById("imageGeneratorForm");
  const status = document.getElementById("imageGeneratorStatus");
  const result = document.getElementById("imageGeneratorResult");
  const preview = document.getElementById("generatedImagePreview");

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type='submit']");
    const token = await window.RoleSiftAuth.getAccessToken();
    if (!token) {
      status.textContent = "Log in as an admin before generating images.";
      return;
    }

    button.disabled = true;
    button.textContent = "Generating...";
    status.textContent = "Generating image server-side...";
    result.hidden = true;
    preview.removeAttribute("src");

    try {
      const response = await fetch("/api/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          prompt: document.getElementById("imagePrompt").value,
          size: document.getElementById("imageSize").value,
          format: document.getElementById("imageFormat").value
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.message || "Image generation failed.");
      const image = data.image || {};
      preview.src = image.data_url || image.url || "";
      result.hidden = !preview.src;
      status.textContent = `Generated ${data.size || ""} ${String(data.format || "").toUpperCase()} image with ${data.model || "the configured image model"}.`;
    } catch (error) {
      status.textContent = error.message || "Image generation failed.";
    } finally {
      button.disabled = false;
      button.textContent = "Generate image";
    }
  });
})();
