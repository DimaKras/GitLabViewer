const state = {
  baseUrl: "",
  authMode: "token",
  token: "",
  oauthToken: "",
  username: "",
  password: "",
  projects: [],
  selectedProject: null,
  branches: [],
  commitPage: 1,
  mrPage: 1,
  activeTab: "branches",
};

const els = {
  gitlabUrl: document.querySelector("#gitlabUrl"),
  authMode: document.querySelectorAll('input[name="authMode"]'),
  tokenFields: document.querySelector("#tokenFields"),
  passwordFields: document.querySelector("#passwordFields"),
  gitlabToken: document.querySelector("#gitlabToken"),
  gitlabUsername: document.querySelector("#gitlabUsername"),
  gitlabPassword: document.querySelector("#gitlabPassword"),
  rememberSettings: document.querySelector("#rememberSettings"),
  connectBtn: document.querySelector("#connectBtn"),
  clearBtn: document.querySelector("#clearBtn"),
  repoSearch: document.querySelector("#repoSearch"),
  repoList: document.querySelector("#repoList"),
  repoCount: document.querySelector("#repoCount"),
  projectNamespace: document.querySelector("#projectNamespace"),
  projectTitle: document.querySelector("#projectTitle"),
  projectLink: document.querySelector("#projectLink"),
  status: document.querySelector("#status"),
  tabs: document.querySelectorAll(".tab"),
  branchesTab: document.querySelector("#branchesTab"),
  commitsTab: document.querySelector("#commitsTab"),
  mrsTab: document.querySelector("#mrsTab"),
  branchesList: document.querySelector("#branchesList"),
  commitsList: document.querySelector("#commitsList"),
  mrsList: document.querySelector("#mrsList"),
  refreshBranches: document.querySelector("#refreshBranches"),
  commitBranchSelect: document.querySelector("#commitBranchSelect"),
  commitScope: document.querySelector("#commitScope"),
  loadMoreCommits: document.querySelector("#loadMoreCommits"),
  mrStateSelect: document.querySelector("#mrStateSelect"),
  loadMoreMrs: document.querySelector("#loadMoreMrs"),
  emptyTemplate: document.querySelector("#emptyTemplate"),
};

function loadSettings() {
  const saved = JSON.parse(localStorage.getItem("gitlabViewerSettings") || "{}");
  els.gitlabUrl.value = saved.baseUrl || "https://gitlab.com";
  setAuthMode(saved.authMode || "token");
  els.gitlabToken.value = saved.token || "";
  els.gitlabUsername.value = saved.username || "";
  els.gitlabPassword.value = "";
  els.rememberSettings.checked = Boolean(saved.baseUrl || saved.token || saved.username);
}

function saveSettings() {
  if (!els.rememberSettings.checked) return;
  localStorage.setItem(
    "gitlabViewerSettings",
    JSON.stringify({
      baseUrl: state.baseUrl,
      authMode: state.authMode,
      token: state.authMode === "token" ? state.token : "",
      username: state.authMode === "password" ? state.username : "",
    }),
  );
}

function clearSettings() {
  localStorage.removeItem("gitlabViewerSettings");
  els.gitlabToken.value = "";
  els.gitlabUsername.value = "";
  els.gitlabPassword.value = "";
  els.rememberSettings.checked = false;
  showStatus("Сохраненные настройки очищены.");
}

function normalizeBaseUrl(url) {
  return url.trim().replace(/\/+$/, "");
}

function setAuthMode(authMode) {
  state.authMode = authMode;
  els.authMode.forEach((input) => {
    input.checked = input.value === authMode;
  });
  els.tokenFields.classList.toggle("hidden", authMode !== "token");
  els.passwordFields.classList.toggle("hidden", authMode !== "password");
}

function authHeaders() {
  if (state.authMode === "password") {
    return {
      Authorization: `Bearer ${state.oauthToken}`,
    };
  }

  return {
    "PRIVATE-TOKEN": state.token,
  };
}

async function loginWithPassword() {
  const response = await fetch(`${state.baseUrl}/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "password",
      username: state.username,
      password: state.password,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`${response.status} ${response.statusText}: ${details.slice(0, 220)}`);
  }

  const data = await response.json();
  state.oauthToken = data.access_token || "";
  if (!state.oauthToken) {
    throw new Error("GitLab не вернул OAuth access token.");
  }
}

async function gitlab(path, params = {}) {
  const url = new URL(`${state.baseUrl}/api/v4${path}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  });

  const response = await fetch(url, {
    headers: {
      ...authHeaders(),
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`${response.status} ${response.statusText}: ${details.slice(0, 220)}`);
  }

  return {
    data: await response.json(),
    nextPage: response.headers.get("x-next-page"),
  };
}

function showStatus(message, isError = false) {
  els.status.textContent = message;
  els.status.classList.toggle("error", isError);
  els.status.classList.remove("hidden");
}

function hideStatus() {
  els.status.classList.add("hidden");
}

function emptyNode(message = "Нет данных для отображения.") {
  const node = els.emptyTemplate.content.firstElementChild.cloneNode(true);
  node.querySelector("span").textContent = message;
  return node;
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("ru", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function escapeHtml(value = "") {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function connect() {
  state.baseUrl = normalizeBaseUrl(els.gitlabUrl.value || "https://gitlab.com");
  state.authMode = document.querySelector('input[name="authMode"]:checked')?.value || "token";
  state.token = els.gitlabToken.value.trim();
  state.username = els.gitlabUsername.value.trim();
  state.password = els.gitlabPassword.value;

  if (!state.baseUrl) {
    showStatus("Укажите URL GitLab.", true);
    return;
  }

  if (state.authMode === "token" && !state.token) {
    showStatus("Укажите personal access token.", true);
    return;
  }

  if (state.authMode === "password" && (!state.username || !state.password)) {
    showStatus("Укажите логин и пароль.", true);
    return;
  }

  els.connectBtn.disabled = true;
  showStatus(state.authMode === "password" ? "Выполняю вход..." : "Загружаю репозитории...");

  try {
    state.oauthToken = "";
    if (state.authMode === "password") {
      await loginWithPassword();
    }
    saveSettings();
    showStatus("Загружаю репозитории...");
    const { data } = await gitlab("/projects", {
      membership: true,
      simple: true,
      order_by: "last_activity_at",
      sort: "desc",
      per_page: 100,
    });
    state.projects = data;
    renderProjects();
    showStatus(`Готово: найдено репозиториев ${data.length}.`);
  } catch (error) {
    showStatus(`Не удалось подключиться: ${error.message}`, true);
  } finally {
    els.connectBtn.disabled = false;
  }
}

function renderProjects() {
  const query = els.repoSearch.value.trim().toLowerCase();
  const projects = state.projects.filter((project) => {
    return `${project.path_with_namespace} ${project.name}`.toLowerCase().includes(query);
  });

  els.repoCount.textContent = String(projects.length);
  els.repoList.innerHTML = "";

  if (!projects.length) {
    els.repoList.append(emptyNode("Репозитории не найдены."));
    return;
  }

  projects.forEach((project) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `repo-item ${state.selectedProject?.id === project.id ? "active" : ""}`;
    button.innerHTML = `
      <span class="repo-name">${escapeHtml(project.name)}</span>
      <span class="repo-meta">
        <span>${escapeHtml(project.path_with_namespace)}</span>
        <span>обновлен ${formatDate(project.last_activity_at)}</span>
      </span>
    `;
    button.addEventListener("click", () => selectProject(project));
    els.repoList.append(button);
  });
}

async function selectProject(project) {
  state.selectedProject = project;
  state.branches = [];
  state.commitPage = 1;
  state.mrPage = 1;
  renderProjects();
  renderProjectHeader();
  clearProjectPanels();
  await Promise.all([loadBranches(), loadCommits(true), loadMergeRequests(true)]);
}

function renderProjectHeader() {
  const project = state.selectedProject;
  els.projectNamespace.textContent = project.namespace?.full_path || project.path_with_namespace;
  els.projectTitle.textContent = project.name;
  els.projectLink.href = project.web_url;
  els.projectLink.classList.remove("hidden");
}

function clearProjectPanels() {
  els.branchesList.innerHTML = "";
  els.commitsList.innerHTML = "";
  els.mrsList.innerHTML = "";
  els.commitBranchSelect.innerHTML = '<option value="">Все доступные коммиты</option>';
  els.loadMoreCommits.classList.add("hidden");
  els.loadMoreMrs.classList.add("hidden");
}

async function loadBranches() {
  if (!state.selectedProject) return;
  showStatus("Загружаю ветки...");

  try {
    const { data } = await gitlab(`/projects/${state.selectedProject.id}/repository/branches`, {
      per_page: 100,
    });
    state.branches = data;
    renderBranches(data);
    renderBranchOptions(data);
    hideStatus();
  } catch (error) {
    showStatus(`Не удалось загрузить ветки: ${error.message}`, true);
  }
}

function renderBranches(branches) {
  els.branchesList.innerHTML = "";

  if (!branches.length) {
    els.branchesList.append(emptyNode("Веток не найдено."));
    return;
  }

  branches.forEach((branch) => {
    const item = document.createElement("article");
    item.className = "data-item";
    item.innerHTML = `
      <div class="item-title">${escapeHtml(branch.name)}</div>
      <div class="item-meta">
        ${branch.default ? '<span class="badge green">default</span>' : ""}
        ${branch.protected ? '<span class="badge orange">protected</span>' : ""}
        ${branch.merged ? '<span class="badge">merged</span>' : ""}
        <span>${escapeHtml(branch.commit?.short_id || "")}</span>
        <span>${escapeHtml(branch.commit?.title || "")}</span>
      </div>
    `;
    item.addEventListener("dblclick", () => {
      els.commitBranchSelect.value = branch.name;
      setActiveTab("commits");
      loadCommits(true);
    });
    els.branchesList.append(item);
  });
}

function renderBranchOptions(branches) {
  const current = els.commitBranchSelect.value;
  els.commitBranchSelect.innerHTML = '<option value="">Все доступные коммиты</option>';
  branches.forEach((branch) => {
    const option = document.createElement("option");
    option.value = branch.name;
    option.textContent = branch.name;
    els.commitBranchSelect.append(option);
  });
  els.commitBranchSelect.value = current;
}

async function loadCommits(reset = false) {
  if (!state.selectedProject) return;
  if (reset) {
    state.commitPage = 1;
    els.commitsList.innerHTML = "";
  }

  showStatus("Загружаю историю коммитов...");

  try {
    const branch = els.commitBranchSelect.value;
    const { data, nextPage } = await gitlab(`/projects/${state.selectedProject.id}/repository/commits`, {
      ref_name: branch,
      all: branch ? "" : true,
      with_stats: true,
      per_page: 30,
      page: state.commitPage,
    });
    renderCommits(data, !reset);
    els.commitScope.textContent = branch ? `Ветка: ${branch}` : "Все доступные коммиты";
    els.loadMoreCommits.classList.toggle("hidden", !nextPage);
    state.commitPage = nextPage ? Number(nextPage) : state.commitPage;
    hideStatus();
  } catch (error) {
    showStatus(`Не удалось загрузить коммиты: ${error.message}`, true);
  }
}

function renderCommits(commits, append = false) {
  if (!append) els.commitsList.innerHTML = "";

  if (!commits.length && !append) {
    els.commitsList.append(emptyNode("Коммитов не найдено."));
    return;
  }

  commits.forEach((commit) => {
    const item = document.createElement("article");
    item.className = "data-item";
    item.dataset.sha = commit.id;
    item.innerHTML = `
      <div class="item-title">${escapeHtml(commit.title || commit.message)}</div>
      <div class="item-meta">
        <span class="badge">${escapeHtml(commit.short_id)}</span>
        <span>${escapeHtml(commit.author_name || "")}</span>
        <span>${formatDate(commit.created_at)}</span>
        ${
          commit.stats
            ? `<span>+${commit.stats.additions} -${commit.stats.deletions}</span>`
            : ""
        }
      </div>
      <div class="commit-actions">
        <a class="secondary-btn" href="${commit.web_url}" target="_blank" rel="noreferrer">GitLab</a>
        <button class="secondary-btn" type="button" data-comments="${commit.id}">Комментарии</button>
      </div>
      <div class="comments hidden"></div>
    `;
    item.querySelector("[data-comments]").addEventListener("click", () => loadCommitComments(item, commit.id));
    els.commitsList.append(item);
  });
}

async function loadCommitComments(item, sha) {
  const commentsBox = item.querySelector(".comments");

  if (!commentsBox.classList.contains("hidden")) {
    commentsBox.classList.add("hidden");
    return;
  }

  commentsBox.classList.remove("hidden");
  commentsBox.textContent = "Загружаю комментарии...";

  try {
    const [{ data: comments }, { data: discussions }] = await Promise.all([
      gitlab(`/projects/${state.selectedProject.id}/repository/commits/${sha}/comments`, { per_page: 100 }),
      gitlab(`/projects/${state.selectedProject.id}/repository/commits/${sha}/discussions`, { per_page: 100 }),
    ]);

    const notes = [
      ...comments.map((comment) => ({
        author: comment.author?.name || "unknown",
        date: comment.created_at,
        body: comment.note,
      })),
      ...discussions.flatMap((discussion) =>
        (discussion.notes || []).map((note) => ({
          author: note.author?.name || "unknown",
          date: note.created_at,
          body: note.body,
        })),
      ),
    ];

    commentsBox.innerHTML = "";
    if (!notes.length) {
      commentsBox.append(emptyNode("Комментариев к этому коммиту нет."));
      return;
    }

    notes.forEach((note) => {
      const comment = document.createElement("div");
      comment.className = "comment";
      comment.innerHTML = `<strong>${escapeHtml(note.author)}</strong> <span class="muted">${formatDate(
        note.date,
      )}</span><br>${escapeHtml(note.body || "")}`;
      commentsBox.append(comment);
    });
  } catch (error) {
    commentsBox.textContent = `Не удалось загрузить комментарии: ${error.message}`;
  }
}

async function loadMergeRequests(reset = false) {
  if (!state.selectedProject) return;
  if (reset) {
    state.mrPage = 1;
    els.mrsList.innerHTML = "";
  }

  showStatus("Загружаю merge requests...");

  try {
    const { data, nextPage } = await gitlab(`/projects/${state.selectedProject.id}/merge_requests`, {
      state: els.mrStateSelect.value,
      scope: "all",
      order_by: "updated_at",
      sort: "desc",
      per_page: 30,
      page: state.mrPage,
    });
    renderMergeRequests(data, !reset);
    els.loadMoreMrs.classList.toggle("hidden", !nextPage);
    state.mrPage = nextPage ? Number(nextPage) : state.mrPage;
    hideStatus();
  } catch (error) {
    showStatus(`Не удалось загрузить merge requests: ${error.message}`, true);
  }
}

function renderMergeRequests(mrs, append = false) {
  if (!append) els.mrsList.innerHTML = "";

  if (!mrs.length && !append) {
    els.mrsList.append(emptyNode("Merge requests не найдены."));
    return;
  }

  mrs.forEach((mr) => {
    const stateClass = mr.state === "opened" ? "green" : mr.state === "merged" ? "orange" : "red";
    const item = document.createElement("article");
    item.className = "data-item";
    item.innerHTML = `
      <div class="item-title">!${mr.iid} ${escapeHtml(mr.title)}</div>
      <div class="item-meta">
        <span class="badge ${stateClass}">${escapeHtml(mr.state)}</span>
        <span>${escapeHtml(mr.source_branch)} → ${escapeHtml(mr.target_branch)}</span>
        <span>${escapeHtml(mr.author?.name || "")}</span>
        <span>обновлен ${formatDate(mr.updated_at)}</span>
      </div>
      <div class="commit-actions">
        <a class="secondary-btn" href="${mr.web_url}" target="_blank" rel="noreferrer">GitLab</a>
      </div>
    `;
    els.mrsList.append(item);
  });
}

function setActiveTab(tabName) {
  state.activeTab = tabName;
  els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === tabName));
  els.branchesTab.classList.toggle("hidden", tabName !== "branches");
  els.commitsTab.classList.toggle("hidden", tabName !== "commits");
  els.mrsTab.classList.toggle("hidden", tabName !== "mrs");
}

els.connectBtn.addEventListener("click", connect);
els.clearBtn.addEventListener("click", clearSettings);
els.authMode.forEach((input) => input.addEventListener("change", () => setAuthMode(input.value)));
els.repoSearch.addEventListener("input", renderProjects);
els.refreshBranches.addEventListener("click", loadBranches);
els.commitBranchSelect.addEventListener("change", () => loadCommits(true));
els.mrStateSelect.addEventListener("change", () => loadMergeRequests(true));
els.loadMoreCommits.addEventListener("click", () => loadCommits(false));
els.loadMoreMrs.addEventListener("click", () => loadMergeRequests(false));
els.tabs.forEach((tab) => tab.addEventListener("click", () => setActiveTab(tab.dataset.tab)));

loadSettings();
renderProjects();
