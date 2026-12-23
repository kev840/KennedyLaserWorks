(() => {
  const reference = document.querySelector("[data-inquiry-reference]");
  if (!reference) return;
  const params = new URLSearchParams(location.search);
  const product = params.get("product"), project = params.get("project");
  const value = (product || project || "").trim().slice(0, 200);
  if (!value) return;
  reference.defaultValue = value; reference.value = value;
  const type = document.querySelector("#contact-project-type, #project-type");
  const choice = product && type?.id === "contact-project-type" ? "Product question" : "Customize an existing product or project";
  if (type && [...type.options].some((option) => option.value === choice)) {
    type.value = choice; type.selectedOptions[0].defaultSelected = true;
  }
})();
