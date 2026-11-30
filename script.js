document.addEventListener("DOMContentLoaded", () => {
  const currentPage = window.location.pathname.split("/").pop() || "Index.html";
  document.querySelectorAll(".nav-btn, .nav-cta").forEach((link) => {
    const target = link.getAttribute("href");
    if (target === currentPage) {
      link.classList.add("active");
    }
  });
});

//scroll

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll('a[href^="index.html"]').forEach(anchor => {
    anchor.addEventListener("click", function (e) {
      const targetId = this.getAttribute("href").substring(1);
      const targetElement = document.getElementById(targetId);

      if (targetElement) {
        e.preventDefault();
        targetElement.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
        history.pushState(null, null, this.getAttribute("href"));
      }
    });
  });
});

const practiceModules = {
  limits: {
    title: "Limits & Continuity",
    levels: []
  }
};

function parseEnumerateItems(source, startAt = 0) {
  const beginPattern = /\\begin\{enumerate\}/g;
  beginPattern.lastIndex = startAt;
  const begin = beginPattern.exec(source);
  if (!begin) {
    const remaining = source.slice(startAt).replace(/%[^\r\n]*/g, "").trim();
    if (!remaining) return [];
    throw new Error("An enumerate list is missing.");
  }

  const tokens = /\\begin\{enumerate\}|\\end\{enumerate\}|\\item\b|%[^\r\n]*/g;
  tokens.lastIndex = beginPattern.lastIndex;
  let depth = 1;
  let itemStart = null;
  const items = [];
  let token;

  while ((token = tokens.exec(source))) {
    if (token[0][0] === "%") continue;

    if (token[0] === "\\begin{enumerate}") {
      depth += 1;
    } else if (token[0] === "\\end{enumerate}") {
      if (depth === 1) {
        if (itemStart !== null) items.push(source.slice(itemStart, token.index).trim());
        return items;
      }
      depth -= 1;
    } else if (depth === 1) {
      if (itemStart !== null) items.push(source.slice(itemStart, token.index).trim());
      itemStart = tokens.lastIndex;
    }
  }

  throw new Error("An enumerate list is not closed.");
}

function stripLatexComments(text) {
  return text.replace(/(^|[^\\])%[^\r\n]*/gm, "$1").trim();
}

function normalizeLatexAnswer(text) {
  return stripLatexComments(text)
    .replace(/\$/g, "")
    .replace(/\s+/g, "")
    .replace(/[{}]/g, "");
}

function prepareSolutionForRendering(solution) {
  return stripLatexComments(solution)
    .replace(/\\begin\{enumerate\}|\\end\{enumerate\}/g, "")
    .replace(/\\item\b/g, "\n\nStep: ")
    .replace(/\\begin\{align\*?\}/g, "$$\\begin{aligned}")
    .replace(/\\end\{align\*?\}/g, "\\end{aligned}$$")
    .trim();
}

function renderMath(element) {
  if (!element || typeof renderMathInElement !== "function") return;

  try {
    renderMathInElement(element, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
        { left: "$", right: "$", display: false }
      ],
      throwOnError: false
    });
  } catch (error) {
    console.error("Could not render quiz mathematics.", error);
  }
}

function parsePracticeProblems(texSource) {
  const sections = [...texSource.matchAll(/\\section\*?\s*\{([^}]+)\}/g)];
  if (sections.length === 0) {
    throw new Error("No LaTeX sections found. Add a section such as \\section*{Limits Practice}.");
  }

  const sectionIndex = sections.findIndex(section => /limits/i.test(section[1]));
  if (sectionIndex < 0) {
    throw new Error('No "Limits Practice" section was found.');
  }

  const section = sections[sectionIndex];
  const sectionStart = section.index + section[0].length;
  const nextSection = sections[sectionIndex + 1];
  const sectionBody = texSource.slice(sectionStart, nextSection ? nextSection.index : undefined);
  const levelHeadings = [...sectionBody.matchAll(/\\subsection\*?\s*\{\s*Level\s+(\d+)\s*\}/gi)];
  if (levelHeadings.length === 0) {
    throw new Error('No difficulty levels were found. Add headings such as \\subsection*{Level 1}.');
  }

  const seenLevels = new Set();
  const levels = levelHeadings.map((heading, levelIndex) => {
    const levelNumber = Number(heading[1]);
    if (levelNumber < 1 || seenLevels.has(levelNumber)) {
      throw new Error(`Difficulty level ${heading[1]} is invalid or duplicated.`);
    }
    seenLevels.add(levelNumber);

    const levelStart = heading.index + heading[0].length;
    const nextHeading = levelHeadings[levelIndex + 1];
    const levelBody = sectionBody.slice(levelStart, nextHeading ? nextHeading.index : undefined);
    const items = parseEnumerateItems(levelBody);
    const questions = items.map((item, itemIndex) => {
      const choicesMarker = /%[ \t]*choices\b/i.exec(item);
      const answerMatch = /%[ \t]*answer\s*:\s*([^\r\n]+)/i.exec(item);
      const solutionMarker = /%[ \t]*solution\b/i.exec(item);
      const problemNumber = itemIndex + 1;
      if (!choicesMarker || !answerMatch || !solutionMarker) {
        throw new Error(
          `Problem ${problemNumber} in "Level ${levelNumber}" needs % Choices, % answer:, and % solution markers.`
        );
      }

      const answer = answerMatch[1].trim();
      const prompt = stripLatexComments(item.slice(0, choicesMarker.index))
        .replace(/\\label\{[^}]*\}/g, "")
        .trim();
      if (!prompt) {
        throw new Error(`Problem ${problemNumber} in "Level ${levelNumber}" has no question text.`);
      }

      const choices = parseEnumerateItems(item, choicesMarker.index + choicesMarker[0].length)
        .map(stripLatexComments)
        .filter(Boolean);
      if (choices.length < 2) {
        throw new Error(`Problem ${problemNumber} in "Level ${levelNumber}" needs at least two choices.`);
      }

      const matchingChoice = choices.findIndex(
        choice => normalizeLatexAnswer(choice) === normalizeLatexAnswer(answer)
      );
      const correctChoiceIndex = /^\d+$/.test(answer)
        ? (matchingChoice >= 0 ? matchingChoice : Number(answer) - 1)
        : matchingChoice;
      if (correctChoiceIndex < 0 || correctChoiceIndex >= choices.length) {
        throw new Error(`Problem ${problemNumber} in "Level ${levelNumber}" has an answer that does not match a choice.`);
      }

      const solution = prepareSolutionForRendering(
        item.slice(solutionMarker.index + solutionMarker[0].length)
      );
      if (!solution) {
        throw new Error(`Problem ${problemNumber} in "Level ${levelNumber}" has an empty solution.`);
      }

      return {
        prompt,
        choices,
        correctChoiceIndex,
        answers: [choices[correctChoiceIndex]],
        solution
      };
    });

    return { level: levelNumber, questions };
  });

  return { limits: levels.sort((a, b) => a.level - b.level) };
}

let loadedEquationSource = null;

async function loadExternalEquations() {
  const status = document.getElementById("equation-source-status");
  if (!status) return;

  try {
    const sourceUrl = new URL("equation.tex", window.location.href);
    const response = await fetch(sourceUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`equation.tex returned HTTP ${response.status}.`);
    }

    const texSource = await response.text();
    const importedProblems = parsePracticeProblems(texSource);
    if (!importedProblems.limits || importedProblems.limits.length === 0) {
      throw new Error('No difficulty levels were found in the "Limits Practice" section.');
    }

    const sourceChanged = loadedEquationSource !== texSource;
    if (sourceChanged) {
      practiceResults.limits = {};
    }

    practiceModules.limits.levels = importedProblems.limits;
    importedProblems.limits.forEach(level => {
      const results = practiceResults.limits[level.level];
      if (!results || results.length !== level.questions.length) {
        practiceResults.limits[level.level] = level.questions.map(() => null);
      }
    });
    if (sourceChanged) {
      loadedEquationSource = texSource;
    }
    status.textContent = "";
    status.hidden = true;
    status.classList.remove("equation-source-error", "equation-source-success");
    return true;
  } catch (error) {
    console.error("Could not import practice problems from equation.tex.", error);
    status.hidden = false;
    status.textContent = window.location.protocol === "file:"
      ? "Could not import equation.tex from a file URL. Open the Website folder through VS Code Live Server or another local web server."
      : `Could not import equation.tex: ${error.message}`;
    status.classList.remove("equation-source-success");
    status.classList.add("equation-source-error");
    return false;
  }
}

let activePracticeModule = null;
let activeDifficultyLevel = null;
let activeQuestionIndex = 0;
let activeQuizQuestions = [];
const practiceResults = { limits: {} };

function getActivePracticeLevel() {
  if (activePracticeModule !== "limits") return null;
  return practiceModules.limits.levels.find(level => level.level === activeDifficultyLevel) || null;
}

function getActivePracticeResults() {
  if (!activePracticeModule || activeDifficultyLevel === null) return null;
  return practiceResults[activePracticeModule][activeDifficultyLevel];
}

function openStudyPanel(panelKey) {
  const sections = {
    practice: "drawer-practice",
    lessons: "drawer-lessons",
    progress: "drawer-progress"
  };
  const sectionId = sections[panelKey];
  if (!sectionId) {
    console.error(`Unknown study panel: ${panelKey}`);
    return;
  }

  Object.values(sections).forEach(id => {
    document.getElementById(id).classList.toggle("hidden", id !== sectionId);
  });
  if (panelKey === "practice") {
    document.getElementById("practice-topic-list").classList.remove("hidden");
    document.getElementById("limits-difficulty-selection").classList.add("hidden");
  }
  document.getElementById("study-drawer-title").textContent =
    panelKey === "practice" ? "Practice Sets" : panelKey === "lessons" ? "Lessons" : "Progress Tracker";
  document.getElementById("drawer-backdrop").classList.remove("hidden");
  document.getElementById("study-drawer").classList.remove("hidden");
  document.body.classList.add("dialog-open");

  if (panelKey === "progress") renderProgressTracker();
  document.getElementById("study-drawer").querySelector(".icon-close-btn").focus();
}

function closeStudyPanel() {
  document.getElementById("study-drawer").classList.add("hidden");
  document.getElementById("drawer-backdrop").classList.add("hidden");
  if (document.getElementById("quiz-overlay").classList.contains("hidden")) {
    document.body.classList.remove("dialog-open");
  }
}

async function openLimitsLesson(event) {
  if (event) event.preventDefault();
  const overlay = document.getElementById("lesson-overlay");
  const status = document.getElementById("lesson-source-status");
  const frame = document.getElementById("lesson-pdf");
  const openPdf = document.getElementById("lesson-open-pdf");
  closeStudyPanel();
  overlay.classList.remove("hidden");
  document.body.classList.add("dialog-open");
  status.hidden = false;
  status.textContent = "Loading the compiled lesson...";
  status.classList.remove("equation-source-error");
  frame.removeAttribute("src");

  try {
    const lessonUrl = new URL("lesson.tex", window.location.href);
    const pdfUrl = new URL("lesson.pdf", window.location.href);
    const [lessonResponse, pdfResponse] = await Promise.all([
      fetch(lessonUrl, { cache: "no-store" }),
      fetch(pdfUrl, { cache: "no-store" })
    ]);
    if (!lessonResponse.ok) {
      throw new Error(`lesson.tex returned HTTP ${lessonResponse.status}.`);
    }
    if (!pdfResponse.ok) {
      throw new Error("lesson.pdf is missing. Compile lesson.tex to lesson.pdf, then reopen the lesson.");
    }

    const texModified = Date.parse(lessonResponse.headers.get("Last-Modified") || "");
    const pdfModified = Date.parse(pdfResponse.headers.get("Last-Modified") || "");
    if (Number.isFinite(texModified) && Number.isFinite(pdfModified) && texModified > pdfModified) {
      throw new Error("lesson.pdf is older than lesson.tex. Recompile lesson.tex to lesson.pdf, then reopen the lesson.");
    }

    const texSource = await lessonResponse.text();
    const titleMatch = /\\title\s*\{([^}]*)\}/.exec(texSource);
    document.getElementById("lesson-module-title").textContent =
      titleMatch ? titleMatch[1].trim() : "Lesson";
    pdfUrl.searchParams.set("updated", Date.now().toString());
    openPdf.href = pdfUrl.href;
    openPdf.hidden = false;
    frame.src = pdfUrl.href;
    status.hidden = true;
    status.textContent = "";
  } catch (error) {
    console.error("Could not load the compiled lesson.", error);
    status.textContent = window.location.protocol === "file:"
      ? "Could not load the lesson from a file URL. Open the Website folder through VS Code Live Server or another local web server."
      : `Could not load the lesson: ${error.message}`;
    status.classList.add("equation-source-error");
  }

  document.getElementById("lesson-close-button").focus();
}

function closeLessonModule() {
  const overlay = document.getElementById("lesson-overlay");
  if (!overlay) return;
  overlay.classList.add("hidden");
  if (document.getElementById("study-drawer").classList.contains("hidden") &&
      document.getElementById("quiz-overlay").classList.contains("hidden")) {
    document.body.classList.remove("dialog-open");
  }
  document.getElementById("open-limits-lesson").focus();
}

async function openPracticeModule(moduleKey) {
  if (moduleKey !== "limits") {
    console.error(`Unknown practice module: ${moduleKey}`);
    return;
  }
  if (!await loadExternalEquations()) {
    return;
  }

  document.getElementById("practice-topic-list").classList.add("hidden");
  document.getElementById("limits-difficulty-selection").classList.remove("hidden");
  document.getElementById("study-drawer-title").textContent = practiceModules.limits.title;
  renderDifficultyLevels();
}

function backToPracticeTopics() {
  document.getElementById("limits-difficulty-selection").classList.add("hidden");
  document.getElementById("practice-topic-list").classList.remove("hidden");
  document.getElementById("study-drawer-title").textContent = "Practice Sets";
}

function renderDifficultyLevels() {
  const levelList = document.getElementById("limits-level-list");
  levelList.replaceChildren();

  practiceModules.limits.levels.forEach(level => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "practice-topic-btn";
    button.disabled = level.questions.length === 0;

    const title = document.createElement("strong");
    title.textContent = `Level ${level.level}`;
    const detail = document.createElement("span");
    detail.textContent = level.questions.length === 0
      ? "No problems yet — add questions in equation.tex"
      : `${level.questions.length} question${level.questions.length === 1 ? "" : "s"}`;
    button.append(title, detail);
    if (!button.disabled) {
      button.addEventListener("click", () => openLimitsLevel(level.level));
    }
    levelList.append(button);
  });
}

function openLimitsLevel(levelNumber) {
  const level = practiceModules.limits.levels.find(item => item.level === levelNumber);
  if (!level || level.questions.length === 0) return;

  activePracticeModule = "limits";
  activeDifficultyLevel = levelNumber;
  activeQuestionIndex = 0;
  activeQuizQuestions = level.questions.map(shuffleQuestionChoices);
  if (!practiceResults.limits[levelNumber] ||
      practiceResults.limits[levelNumber].length !== level.questions.length) {
    practiceResults.limits[levelNumber] = level.questions.map(() => null);
  }
  closeStudyPanel();
  document.getElementById("quiz-overlay").classList.remove("hidden");
  document.body.classList.add("dialog-open");
  document.getElementById("quiz-feedback").textContent = "";
  document.getElementById("quiz-module-title").textContent =
    `${practiceModules.limits.title} — Level ${levelNumber}`;
  renderQuizQuestion();
  const firstAnswer = document.querySelector('#quiz-choice-list input') ||
    document.getElementById("quiz-answer-input");
  firstAnswer.focus();
}

function closePracticeModule() {
  document.getElementById("quiz-overlay").classList.add("hidden");
  activePracticeModule = null;
  activeDifficultyLevel = null;
  activeQuizQuestions = [];
  document.body.classList.remove("dialog-open");
  openStudyPanel("practice");
}

function shuffleQuestionChoices(question) {
  const choices = question.choices.map((text, originalIndex) => ({ text, originalIndex }));
  for (let index = choices.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [choices[index], choices[randomIndex]] = [choices[randomIndex], choices[index]];
  }

  const correctChoiceIndex = choices.findIndex(
    choice => choice.originalIndex === question.correctChoiceIndex
  );
  return {
    ...question,
    choices: choices.map(choice => choice.text),
    correctChoiceIndex,
    answers: [choices[correctChoiceIndex].text]
  };
}

function renderQuizQuestion() {
  const level = getActivePracticeLevel();
  const results = getActivePracticeResults();
  if (!level || !results) return;
  const questions = activeQuizQuestions;
  const question = questions[activeQuestionIndex];
  const previousResult = results[activeQuestionIndex];
  const input = document.getElementById("quiz-answer-input");
  const choiceList = document.getElementById("quiz-choice-list");
  const feedback = document.getElementById("quiz-feedback");
  const indicators = document.getElementById("quiz-question-indicators");

  const questionText = document.getElementById("quiz-question-text");
  questionText.textContent = question.prompt;
  renderMath(questionText);
  document.getElementById("quiz-question-count").textContent =
    `Question ${activeQuestionIndex + 1} of ${questions.length}`;
  const hasChoices = Array.isArray(question.choices) && question.choices.length > 0;
  input.hidden = hasChoices;
  input.disabled = Boolean(previousResult);
  choiceList.hidden = !hasChoices;
  choiceList.replaceChildren();
  input.value = previousResult && !hasChoices ? previousResult.answer : "";
  const submitButton = document.querySelector('#quiz-answer-form button[type="submit"]');
  submitButton.disabled = Boolean(previousResult);

  if (hasChoices) {
    question.choices.forEach((choice, index) => {
      const label = document.createElement("label");
      label.className = "quiz-choice-option";

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "quiz-choice";
      radio.value = String(index);
      radio.disabled = Boolean(previousResult);
      radio.checked = Boolean(previousResult && previousResult.answer === choice);
      if (previousResult && index === question.correctChoiceIndex) {
        label.classList.add("correct");
      }
      if (previousResult && choice === previousResult.answer && !previousResult.correct) {
        label.classList.add("incorrect");
      }
      label.classList.toggle("locked", Boolean(previousResult));
      radio.addEventListener("change", () => {
        choiceList.querySelectorAll(".quiz-choice-option").forEach(option => {
          option.classList.remove("selected", "correct", "incorrect");
        });
        label.classList.add("selected");
      });

      const choiceText = document.createElement("span");
      choiceText.className = "quiz-choice-text";
      choiceText.textContent = choice;
      label.classList.toggle("selected", radio.checked);
      label.append(radio, choiceText);
      choiceList.append(label);
    });
    renderMath(choiceList);
  }

  feedback.textContent = previousResult ? previousResult.feedback : "";
  feedback.style.color = previousResult ? (previousResult.correct ? "#16a34a" : "#dc2626") : "";
  renderMath(feedback);

  const showSolutionButton = document.getElementById("quiz-show-solution");
  const solution = document.getElementById("quiz-solution");
  showSolutionButton.classList.toggle("hidden", !previousResult || !question.solution);
  solution.hidden = !previousResult || !previousResult.solutionVisible || !question.solution;
  solution.textContent = question.solution || "";
  if (!solution.hidden) renderMath(solution);

  indicators.replaceChildren();
  results.forEach((result, index) => {
    const indicator = document.createElement("button");
    indicator.type = "button";
    indicator.className = "quiz-question-indicator";
    if (result) indicator.classList.add(result.correct ? "correct" : "incorrect");
    if (index === activeQuestionIndex) indicator.classList.add("current");
    indicator.textContent = String(index + 1);
    indicator.setAttribute("aria-label", result
      ? `Question ${index + 1}: ${result.correct ? "correct" : "incorrect"}`
      : `Question ${index + 1}: not answered`);
    indicator.setAttribute("aria-current", index === activeQuestionIndex ? "step" : "false");
    indicator.addEventListener("click", () => {
      activeQuestionIndex = index;
      renderQuizQuestion();
    });
    indicators.append(indicator);
  });

  document.querySelectorAll(".quiz-nav-btn").forEach((button, index) => {
    button.disabled = index === 0
      ? activeQuestionIndex === 0
      : activeQuestionIndex === questions.length - 1;
  });
}

function changeQuizQuestion(offset) {
  const level = getActivePracticeLevel();
  if (!level) return;
  const questionCount = activeQuizQuestions.length;
  const nextIndex = activeQuestionIndex + offset;
  if (nextIndex < 0 || nextIndex >= questionCount) return;

  activeQuestionIndex = nextIndex;
  renderQuizQuestion();
}

function submitQuizAnswer(event) {
  event.preventDefault();
  const input = document.getElementById("quiz-answer-input");
  const feedback = document.getElementById("quiz-feedback");
  const results = getActivePracticeResults();
  const level = getActivePracticeLevel();
  if (!results || !level || results[activeQuestionIndex]) return;
  const question = activeQuizQuestions[activeQuestionIndex];
  const selectedChoice = question.choices
    ? document.querySelector('#quiz-choice-list input[name="quiz-choice"]:checked')
    : null;
  let answer = input.value.trim();
  let choiceIndex = null;
  let correct;

  if (question.choices) {
    if (!selectedChoice) {
      feedback.style.color = "#dc2626";
      feedback.textContent = "Please select an answer.";
      return;
    }

    choiceIndex = Number(selectedChoice.value);
    answer = question.choices[choiceIndex];
    correct = choiceIndex === question.correctChoiceIndex;
  } else {
    if (!answer) {
      feedback.style.color = "#dc2626";
      feedback.textContent = "Please enter an answer.";
      return;
    }

    const normalizedAnswer = answer.toLowerCase().replace(/\s+/g, "");
    correct = question.numericAnswer !== undefined
      ? Number.isFinite(Number(answer)) && Math.abs(Number(answer) - question.numericAnswer) < 0.0001
      : question.answers.some(
        acceptedAnswer => acceptedAnswer.toLowerCase().replace(/\s+/g, "") === normalizedAnswer
      );
  }

  const previousResult = results[activeQuestionIndex];
  const result = {
    answer,
    choiceIndex,
    correct,
    solutionVisible: Boolean(previousResult && previousResult.solutionVisible),
    attempts: previousResult ? [...previousResult.attempts, answer] : [answer],
    feedback: correct
      ? "✓ Correct! Your answer has been recorded."
      : "✗ Incorrect. Your answer has been recorded."
  };
  results[activeQuestionIndex] = result;
  renderQuizQuestion();
  document.getElementById("quiz-show-solution").focus();
}

function showCurrentSolution() {
  if (!activePracticeModule) return;

  const level = getActivePracticeLevel();
  const results = getActivePracticeResults();
  if (!level || !results) return;
  const question = activeQuizQuestions[activeQuestionIndex];
  const result = results[activeQuestionIndex];
  if (!question.solution || !result) return;

  result.solutionVisible = true;
  const solution = document.getElementById("quiz-solution");
  solution.textContent = question.solution;
  solution.hidden = false;
  renderMath(solution);
  requestAnimationFrame(() => {
    solution.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadExternalEquations();

  const answerForm = document.getElementById("quiz-answer-form");
  if (answerForm) answerForm.addEventListener("submit", submitQuizAnswer);

  const showSolutionButton = document.getElementById("quiz-show-solution");
  if (showSolutionButton) showSolutionButton.addEventListener("click", showCurrentSolution);
  const lessonOverlay = document.getElementById("lesson-overlay");
  if (lessonOverlay) {
    lessonOverlay.addEventListener("click", event => {
      if (event.target === lessonOverlay) closeLessonModule();
    });
  }
  renderMath(document.body);

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const lessonOverlay = document.getElementById("lesson-overlay");
    const quizOverlay = document.getElementById("quiz-overlay");
    const studyDrawer = document.getElementById("study-drawer");
    if (lessonOverlay && !lessonOverlay.classList.contains("hidden")) {
      closeLessonModule();
    } else if (quizOverlay && !quizOverlay.classList.contains("hidden")) {
      closePracticeModule();
    } else if (studyDrawer && !studyDrawer.classList.contains("hidden")) {
      closeStudyPanel();
    }
  });
});

function renderProgressTracker() {
  const progressList = document.getElementById("progress-topic-list");
  const summary = document.getElementById("progress-summary");
  progressList.replaceChildren();

  let answeredCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;

  const module = practiceModules.limits;
  let topicAnswered = 0;
  let topicCorrect = 0;
  let topicIncorrect = 0;
  let topicQuestionCount = 0;
  const category = document.createElement("details");
  category.className = "progress-category";
  const categorySummary = document.createElement("summary");
  const categoryTitle = document.createElement("strong");
  categoryTitle.textContent = module.title;
  const categoryCount = document.createElement("span");
  const levelList = document.createElement("div");
  levelList.className = "progress-level-list";

  module.levels.forEach(level => {
    const results = practiceResults.limits[level.level] || level.questions.map(() => null);
    const correct = results.filter(result => result && result.correct).length;
    const incorrect = results.filter(result => result && !result.correct).length;
    const levelAnswered = correct + incorrect;
    answeredCount += correct + incorrect;
    correctCount += correct;
    incorrectCount += incorrect;
    topicAnswered += levelAnswered;
    topicCorrect += correct;
    topicIncorrect += incorrect;
    topicQuestionCount += level.questions.length;

    const item = document.createElement("article");
    item.className = "progress-topic-item";
    const title = document.createElement("h3");
    title.textContent = `Level ${level.level}`;
    const detail = document.createElement("p");
    detail.textContent = `${levelAnswered} of ${level.questions.length} answered · ${correct} correct · ${incorrect} incorrect`;
    item.append(title, detail);
    levelList.append(item);
  });

  categoryCount.textContent = `${topicAnswered} of ${topicQuestionCount} answered · ${topicCorrect} correct · ${topicIncorrect} incorrect`;
  categorySummary.append(categoryTitle, categoryCount);
  category.append(categorySummary, levelList);
  progressList.append(category);
  summary.textContent = `${answeredCount} answered · ${correctCount} correct · ${incorrectCount} incorrect`;
}