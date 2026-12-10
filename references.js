(() => {
  const collection = document.body.dataset.collection;
  const collections = {
    "wedding-photos": "mydear-wedding-photos-v1",
    "bridal-styles": "mydear-bridal-styles-v1",
    "bouquets": "mydear-bouquets-v1",
  };
  const storageKey = collections[collection];
  if (!storageKey) throw new Error("未知的參考照片分類");
  const customType = collection === "wedding-photos";
  const allowedTypes = new Set(["婚紗", "登記"]);

  const get = (id) => document.getElementById(id);
  const editor = get("editor");
  const form = get("photoForm");
  const imageInput = get("imageInput");
  const tagInput = get("tagInput");
  const tagFilter = get("tagFilter");
  const typeInput = get("typeInput");
  const typeFilter = get("typeFilter");
  const searchInput = get("searchInput");
  const notice = get("storageNotice");
  const importFile = get("importFile");
  let records = [];
  let selectedTags = [];
  let editingUid = null;
  let storageReady = true;

  const safeImageUrl = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch {
      return "";
    }
  };

  const isValidRecord = (record) =>
    record && typeof record === "object" &&
    typeof record.uid === "string" && record.uid.trim() &&
    typeof record.imageUrl === "string" && record.imageUrl.length <= 2048 && safeImageUrl(record.imageUrl) &&
    (customType
      ? record.type === undefined || (typeof record.type === "string" && record.type.trim() === record.type && record.type.length <= 80)
      : allowedTypes.has(record.type)) &&
    Array.isArray(record.tags) &&
    record.tags.every((tag) => typeof tag === "string" && tag.trim() === tag && tag.length > 0 && tag.length <= 80) &&
    new Set(record.tags).size === record.tags.length;

  const isValidList = (list) =>
    Array.isArray(list) && list.every(isValidRecord) &&
    new Set(list.map((record) => record.uid)).size === list.length;

  const migrateLegacyList = (list) => {
    if (collection !== "bridal-styles" || !Array.isArray(list)) return list;
    return list.map((record) =>
      record && typeof record === "object" && !Object.prototype.hasOwnProperty.call(record, "type")
        ? { ...record, type: "婚紗" }
        : record);
  };

  const showError = (message) => {
    notice.textContent = message;
    notice.hidden = false;
  };

  const persist = (next, allowRecovery = false) => {
    if (!storageReady && !allowRecovery) return false;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      records = next;
      storageReady = true;
      notice.hidden = true;
      return true;
    } catch (error) {
      showError(`無法儲存資料：${error.message}。請確認瀏覽器允許使用本機儲存空間。`);
      return false;
    }
  };

  const load = () => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === null) return [];
      const original = JSON.parse(stored);
      const parsed = migrateLegacyList(original);
      if (!isValidList(parsed)) throw new Error("儲存資料格式不正確");
      if (collection === "bridal-styles" && original.some((record) => !Object.prototype.hasOwnProperty.call(record, "type"))) {
        localStorage.setItem(storageKey, JSON.stringify(parsed));
      }
      return parsed;
    } catch (error) {
      storageReady = false;
      showError(`無法讀取本頁收藏：${error.message}。已暫停修改及匯出；可匯入本頁備份來取代資料。`);
      return [];
    }
  };

  const compareNames = (a, b) =>
    a.localeCompare(b, "zh-Hant", { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);

  const allTags = () => [...new Set(records.flatMap((record) => record.tags))]
    .sort(compareNames);

  const allLocations = () => [...new Set(records.map((record) => record.type).filter(Boolean))]
    .sort(compareNames);

  const compareRecords = (a, b) => {
    if (!customType) {
      const typeCompare = (a.type === "婚紗" ? 0 : 1) - (b.type === "婚紗" ? 0 : 1);
      if (typeCompare !== 0) return typeCompare;
      const maxLen = Math.max(a.tags.length, b.tags.length);
      for (let i = 0; i < maxLen; i++) {
        const aTag = a.tags[i] || "";
        const bTag = b.tags[i] || "";
        const tagCompare = compareNames(aTag, bTag);
        if (tagCompare !== 0) return tagCompare;
      }
      return 0;
    }
    if (!a.type || !b.type) return Number(!a.type) - Number(!b.type);
    const locationCompare = compareNames(a.type, b.type);
    if (locationCompare !== 0) return locationCompare;
    const maxLen = Math.max(a.tags.length, b.tags.length);
    for (let i = 0; i < maxLen; i++) {
      const aTag = a.tags[i] || "";
      const bTag = b.tags[i] || "";
      const tagCompare = compareNames(aTag, bTag);
      if (tagCompare !== 0) return tagCompare;
    }
    return 0;
  };

  const closeLocations = () => {
    if (!customType) return;
    get("typeSuggestions").hidden = true;
    typeInput.setAttribute("aria-expanded", "false");
    get("showLocations").setAttribute("aria-expanded", "false");
  };

  const showLocations = (query = "") => {
    const suggestions = get("typeSuggestions");
    suggestions.replaceChildren();
    const locations = allLocations().filter((location) =>
      location.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    locations.forEach((location) => {
      const option = document.createElement("button");
      option.type = "button";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(location === typeInput.value));
      option.textContent = location;
      option.addEventListener("click", () => {
        typeInput.value = location;
        typeInput.focus();
        closeLocations();
      });
      suggestions.append(option);
    });
    suggestions.hidden = !locations.length;
    typeInput.setAttribute("aria-expanded", String(!suggestions.hidden));
    get("showLocations").setAttribute("aria-expanded", String(!suggestions.hidden));
  };

  const renderTags = () => {
    const selected = get("selectedTags");
    const suggestions = get("suggestedTags");
    selected.replaceChildren();
    suggestions.replaceChildren();
    [...selectedTags].sort(compareNames).forEach((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tag";
      button.textContent = `${tag} ×`;
      button.setAttribute("aria-label", `移除風格 ${tag}`);
      button.addEventListener("click", () => {
        selectedTags = selectedTags.filter((item) => item !== tag);
        renderTags();
      });
      selected.append(button);
    });
    allTags().filter((tag) => !selectedTags.includes(tag)).forEach((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tag";
      button.textContent = `＋ ${tag}`;
      button.setAttribute("aria-label", `加入風格 ${tag}`);
      button.addEventListener("click", () => {
        selectedTags.push(tag);
        renderTags();
      });
      suggestions.append(button);
    });
    if (!suggestions.childElementCount) suggestions.textContent = "目前沒有可加入的風格";
  };

  const addTag = () => {
    const tag = tagInput.value.trim();
    if (!tag) return;
    if (!selectedTags.includes(tag)) selectedTags.push(tag);
    tagInput.value = "";
    renderTags();
  };

  const openEditor = (record = null) => {
    if (!storageReady) return;
    editingUid = record ? record.uid : null;
    imageInput.value = record ? record.imageUrl : "";
    typeInput.value = record ? (record.type || "") : (customType ? "" : "婚紗");
    closeLocations();
    selectedTags = record ? [...record.tags] : [];
    tagInput.value = "";
    get("editorTitle").textContent = record ? "編輯照片" : "新增照片";
    get("saveButton").textContent = record ? "儲存修改" : "儲存照片";
    get("formError").textContent = "";
    renderTags();
    editor.hidden = false;
    editor.scrollIntoView({ behavior: "smooth", block: "center" });
    imageInput.focus({ preventScroll: true });
  };

  const closeEditor = () => {
    closeLocations();
    editor.hidden = true;
    form.reset();
    selectedTags = [];
    editingUid = null;
    get("formError").textContent = "";
  };

  const createCard = (record) => {
    const card = document.createElement("article");
    card.className = "photo-card";
    const imageArea = document.createElement("div");
    imageArea.className = "card-image";
    const placeholder = document.createElement("div");
    placeholder.className = "image-placeholder";
    placeholder.textContent = "圖片無法顯示";
    const image = document.createElement("img");
    image.src = safeImageUrl(record.imageUrl);
    image.alt = record.tags.length ? `${[...record.tags].sort(compareNames).join("、")}參考照片` : "參考照片";
    image.loading = "lazy";
    image.addEventListener("load", () => placeholder.remove(), { once: true });
    image.addEventListener("error", () => image.remove(), { once: true });
    imageArea.append(placeholder, image);

    const content = document.createElement("div");
    content.className = "card-content";
    const type = document.createElement("div");
    type.className = "card-type";
    type.textContent = `${customType ? "地點" : "類型"}：${record.type || "未設定"}`;
    content.append(type);
    const tags = document.createElement("div");
    tags.className = "tag-list card-tags";
    [...record.tags].sort(compareNames).forEach((tag) => {
      const label = document.createElement("span");
      label.className = "tag";
      label.textContent = tag;
      tags.append(label);
    });
    const actions = document.createElement("div");
    actions.className = "card-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "編輯";
    edit.addEventListener("click", () => openEditor(record));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.textContent = "刪除";
    remove.addEventListener("click", () => {
      if (!window.confirm("確定刪除這張參考照片嗎？")) return;
      if (persist(records.filter((item) => item.uid !== record.uid))) {
        if (editingUid === record.uid) closeEditor();
        render();
      }
    });
    actions.append(edit, remove);
    content.append(tags, actions);
    card.append(imageArea, content);
    return card;
  };

  const render = () => {
    const currentTag = tagFilter.value;
    const tags = allTags();
    tagFilter.replaceChildren(new Option("所有風格", ""));
    tags.forEach((tag) => tagFilter.add(new Option(tag, tag)));
    if (tags.includes(currentTag)) tagFilter.value = currentTag;
    if (customType) {
      const currentType = typeFilter.value;
      const types = allLocations();
      typeFilter.replaceChildren(new Option("所有地點", ""));
      types.forEach((type) => typeFilter.add(new Option(type, type)));
      if (types.includes(currentType)) typeFilter.value = currentType;
    }
    const query = searchInput.value.trim().toLocaleLowerCase();
    const filtered = records.filter((record) =>
      (!tagFilter.value || record.tags.includes(tagFilter.value)) &&
      (!typeFilter.value || record.type === typeFilter.value) &&
      (!query || record.imageUrl.toLocaleLowerCase().includes(query) ||
        (customType && (record.type || "").toLocaleLowerCase().includes(query)) ||
        record.tags.some((tag) => tag.toLocaleLowerCase().includes(query)))).sort(compareRecords);
    get("savedCount").textContent = `已收藏 ${records.length} 張`;
    get("resultCount").textContent = `顯示 ${filtered.length} 張`;
    const gallery = get("gallery");
    gallery.replaceChildren();
    if (filtered.length) {
      filtered.forEach((record) => gallery.append(createCard(record)));
    } else {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const title = document.createElement("strong");
      title.textContent = records.length ? "沒有找到符合的照片。" : "收藏，從第一張開始。";
      const description = document.createElement("span");
      description.textContent = records.length ? "試試其他關鍵字，或清除篩選條件。" : "新增喜歡的照片，留下靈感。";
      empty.append(title, description);
      gallery.append(empty);
    }
  };

  get("openEditor").addEventListener("click", () => openEditor());
  get("closeEditor").addEventListener("click", closeEditor);
  get("cancelForm").addEventListener("click", closeEditor);
  get("addTag").addEventListener("click", addTag);
  if (customType) {
    const picker = get("locationPicker");
    const suggestions = get("typeSuggestions");
    get("showLocations").addEventListener("click", () => {
      if (suggestions.hidden) showLocations();
      else closeLocations();
    });
    typeInput.addEventListener("focus", () => showLocations());
    typeInput.addEventListener("input", () => showLocations(typeInput.value.trim()));
    typeInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeLocations();
      if (event.key === "ArrowDown" && !suggestions.hidden) {
        event.preventDefault();
        suggestions.querySelector("button").focus();
      }
    });
    suggestions.addEventListener("keydown", (event) => {
      const buttons = [...suggestions.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = index + (event.key === "ArrowDown" ? 1 : -1);
        if (next < 0) typeInput.focus();
        else buttons[Math.min(next, buttons.length - 1)].focus();
      } else if (event.key === "Escape") {
        typeInput.focus();
        closeLocations();
      }
    });
    picker.addEventListener("focusout", () => {
      window.setTimeout(() => {
        if (!picker.contains(document.activeElement)) closeLocations();
      }, 0);
    });
  }
  tagInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      addTag();
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const imageUrl = imageInput.value.trim();
    if (!safeImageUrl(imageUrl)) {
      get("formError").textContent = "圖片網址需為有效的 http 或 https 網址。";
      return;
    }
    if (!customType && !allowedTypes.has(typeInput.value)) {
      get("formError").textContent = "請選擇有效的類型。";
      return;
    }
    addTag();
    const uid = editingUid || (window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const record = { uid, imageUrl, tags: [...selectedTags].sort(compareNames) };
    record.type = customType ? typeInput.value.trim() : typeInput.value;
    const next = editingUid
      ? records.map((item) => item.uid === editingUid ? record : item)
      : [...records, record];
    if (persist(next)) {
      closeEditor();
      render();
    }
  });

  searchInput.addEventListener("input", render);
  tagFilter.addEventListener("change", render);
  typeFilter.addEventListener("change", render);
  get("clearFilters").addEventListener("click", () => {
    searchInput.value = "";
    tagFilter.value = "";
    typeFilter.value = "";
    render();
  });
  get("exportButton").addEventListener("click", () => {
    if (!storageReady) return;
    try {
      const data = { version: 1, collection, records };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `mydear-${collection}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showError(`無法匯出照片清單：${error.message}`);
    }
  });
  get("importButton").addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", async () => {
    const [file] = importFile.files;
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const imported = data && migrateLegacyList(data.records);
      if (!data || data.version !== 1 || data.collection !== collection || !isValidList(imported)) {
        throw new Error("檔案格式或照片分類不符，請選擇本頁匯出的有效 JSON 備份。");
      }
      if (persist(imported, true)) {
        closeEditor();
        searchInput.value = "";
        tagFilter.value = "";
        typeFilter.value = "";
        render();
      }
    } catch (error) {
      showError(`匯入失敗：${error.message}`);
    } finally {
      importFile.value = "";
    }
  });

  records = load();
  render();
})();
