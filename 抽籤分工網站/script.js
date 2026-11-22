// 這個網站沒有後端。下面的陣列只在目前開啟的頁面中保存資料。
const tasks = [];       // { name, date }
const members = [];     // 第一輪參與抽籤的暱稱
const assignments = []; // { member, task, extra }
let remaining = [];
let angle = 0;
let spinning = false;

const $ = (id) => document.getElementById(id);
const canvas = $('wheel');
const context = canvas.getContext('2d');
const colors = ['#d7e9e3', '#e8d7c5', '#cbdde6', '#f1e2cc', '#dfe5d4', '#e7d8db'];

function dateText(date) {
  return date ? `截止：${date.replaceAll('-', '/')}` : '未設定截止日期';
}

function showPanel(name, number, title) {
  for (const id of ['setup', 'draw', 'review', 'second', 'final']) {
    $(`${id}Panel`).hidden = id !== name;
  }
  $('stepNumber').textContent = number;
  $('stepTitle').textContent = title;
}

// 依可用寬度將長文字自動換行，避免超過 9 個字就被截斷成「…」
function wrapWheelText(text, maxWidth, maxLines = 3) {
  if (context.measureText(text).width <= maxWidth) return [text];

  const lines = [];
  let current = '';

  for (const char of Array.from(text)) {
    const next = current + char;
    if (context.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = char;
      if (lines.length === maxLines - 1) {
        const rest = text.slice(lines.join('').length);
        lines.push(rest);
        return lines;
      }
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// 用 canvas 畫出等大的扇形。輪盤上的項目改變時，再重畫一次。
function drawWheel(items) {
  const size = canvas.width;
  const center = size / 2;
  const radius = center - 12;
  context.clearRect(0, 0, size, size);

  if (items.length === 0) {
    context.beginPath();
    context.arc(center, center, radius, 0, Math.PI * 2);
    context.fillStyle = '#e3ece8';
    context.fill();
    context.fillStyle = '#829a93';
    context.font = 'bold 22px sans-serif';
    context.textAlign = 'center';
    context.fillText('等待開始', center, center - 50);
    return;
  }

  const slice = Math.PI * 2 / items.length;
  items.forEach((item, index) => {
    const start = -Math.PI / 2 + index * slice;
    context.beginPath();
    context.moveTo(center, center);
    context.arc(center, center, radius, start, start + slice);
    context.closePath();
    context.fillStyle = colors[index % colors.length];
    context.fill();
    context.strokeStyle = '#fffdf9';
    context.lineWidth = 4;
    context.stroke();

    // 讓字沿著半徑排列，依字數與項目數量自動縮放字級並換行，完整顯示全名
    context.save();
    context.translate(center, center);
    context.rotate(start + slice / 2);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#26394b';

    let fontSize = items.length > 9 ? 17 : 21;
    if (item.length > 16) fontSize -= 4;
    else if (item.length > 9) fontSize -= 2;
    fontSize = Math.max(13, fontSize);
    context.font = `bold ${fontSize}px sans-serif`;

    const maxTextWidth = radius * 0.65;
    const maxLines = items.length > 10 ? 1 : items.length > 6 ? 2 : 3;
    const lines = wrapWheelText(item, maxTextWidth, maxLines);
    const lineHeight = fontSize * 1.22;
    const totalHeight = (lines.length - 1) * lineHeight;

    lines.forEach((line, lineIdx) => {
      const yOffset = -totalHeight / 2 + lineIdx * lineHeight;
      context.fillText(line, radius * .61, yOffset, maxTextWidth);
    });

    context.restore();
  });
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.strokeStyle = '#c2d5cf';
  context.lineWidth = 10;
  context.stroke();
}

function renderTasks() {
  const list = $('taskList');
  list.replaceChildren();
  tasks.forEach((task, index) => {
    const row = document.createElement('li');
    const info = document.createElement('span');
    info.className = 'task-info';
    const title = document.createElement('strong');
    const date = document.createElement('small');
    title.textContent = task.name;
    date.textContent = dateText(task.date);
    info.append(title, date);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `移除 ${task.name}`);
    remove.addEventListener('click', () => {
      tasks.splice(index, 1);
      renderTasks();
    });
    row.append(info, remove);
    list.append(row);
  });
  $('startButton').disabled = tasks.length === 0;
  drawWheel(tasks.map(task => task.name));
  $('wheelMode').textContent = tasks.length ? `任務輪盤 · ${tasks.length} 項` : '等待任務加入';
  $('wheelCaption').textContent = tasks.length ? '清單建立完成後，就可以輪流抽籤。' : '輸入任務後，輪盤就會出現。';
}

$('taskForm').addEventListener('submit', (event) => {
  event.preventDefault();
  for (const item of $('taskName').value.replaceAll('，', ',').split(',')) {
    const name = item.trim();
    if (!name) continue;
    tasks.push({ name, date: $('taskDate').value });
  }
  $('taskForm').reset();
  $('taskName').focus();
  renderTasks();
});

$('startButton').addEventListener('click', () => {
  remaining = [...tasks];
  showPanel('draw', '02', '輪流抽出任務');
  $('wheelCaption').textContent = '指針指向的任務，就是這次抽中的結果。';
  updateProgress();
  $('memberName').focus();
});

function updateProgress() {
  $('progressText').textContent = `已抽 ${members.length} 人`;
  $('remainingText').textContent = `剩餘 ${remaining.length} 項任務`;
  $('spinButton').disabled = remaining.length === 0 || spinning;
  $('finishButton').disabled = members.length === 0 || spinning;
  $('wheelMode').textContent = `任務輪盤 · ${remaining.length} 項`;
}

// 預先隨機選一格，再計算要多轉幾度，讓那一格停在上方指針處。
function spin(items, chosenIndex, done) {
  spinning = true;
  const step = 360 / items.length;
  const current = ((angle % 360) + 360) % 360;
  const target = (360 - (chosenIndex + .5) * step + 360) % 360;
  const offset = (target - current + 360) % 360;
  angle += 360 * 5 + offset;
  canvas.style.transform = `rotate(${angle}deg)`;
  window.setTimeout(() => {
    spinning = false;
    done();
  }, 4100);
}

// 輪盤資料變少時先把畫面轉回正面，再重畫新的內容。
function refreshWheel(items) {
  canvas.style.transition = 'none';
  canvas.style.transform = 'rotate(0deg)';
  angle = 0;
  drawWheel(items);
  void canvas.offsetWidth; // 強制瀏覽器完成畫面更新，下一次才有旋轉動畫
  canvas.style.transition = '';
}

$('spinButton').addEventListener('click', () => {
  const name = $('memberName').value.trim();
  const message = $('drawMessage');
  message.classList.remove('error');
  if (!name) {
    message.textContent = '請先輸入這次抽籤者的暱稱。';
    message.classList.add('error');
    return;
  }
  if (members.includes(name)) {
    message.textContent = '這位組員已經抽過第一輪了，請換下一位。';
    message.classList.add('error');
    return;
  }
  if (spinning || remaining.length === 0) return;
  message.textContent = '輪盤轉動中…';
  $('spinButton').disabled = true;
  $('finishButton').disabled = true;
  $('memberName').disabled = true;
  const index = Math.floor(Math.random() * remaining.length);
  spin(remaining, index, () => {
    const task = remaining.splice(index, 1)[0];
    members.push(name);
    assignments.push({ member: name, task, extra: false });
    message.textContent = `${name} 抽到「${task.name}」！${task.date ? dateText(task.date) : ''}`;
    $('memberName').value = '';
    $('memberName').disabled = false;
    refreshWheel(remaining.map(item => item.name));
    updateProgress();
    if (remaining.length === 0) message.textContent += ' 所有任務都已抽完，請完成分配。';
  });
});

function resultList(records) {
  const list = document.createElement('ul');
  list.className = 'result-list';
  records.forEach(record => {
    const row = document.createElement('li');
    const person = document.createElement('span');
    person.className = 'person';
    person.textContent = record.member;
    const detail = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = record.task.name;
    if (record.extra) {
      const badge = document.createElement('em');
      badge.textContent = '兼任';
      title.append(badge);
    }
    const date = document.createElement('small');
    date.textContent = dateText(record.task.date);
    detail.append(title, date);
    row.append(person, detail);
    list.append(row);
  });
  return list;
}

$('finishButton').addEventListener('click', () => {
  if (spinning || members.length === 0) return;
  showPanel('review', '03', '第一輪抽籤結果');
  $('firstResults').replaceChildren(resultList(assignments));
  $('extraPrompt').hidden = remaining.length === 0;
  $('directFinalButton').hidden = remaining.length !== 0;
  $('extraCount').textContent = `還有 ${remaining.length} 項任務尚未分配`;
  $('wheelCaption').textContent = remaining.length ? '還有任務沒分配，準備切換為名字輪盤。' : '所有任務都已分配完成。';
});

// 每一輪先打亂組員順序；人數用完才重新打亂，避免一人連續包辦所有剩餘任務。
function shuffledMembers() {
  const pool = [...members];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

$('secondButton').addEventListener('click', () => {
  showPanel('second', '04', '抽出兼任人選');
  refreshWheel(members);
  $('wheelMode').textContent = `組員名字輪盤 · ${members.length} 人`;
  $('wheelCaption').textContent = '一次啟動，輪盤會自動完成所有剩餘任務。';
  let pool = [];
  function next() {
    if (remaining.length === 0) {
      showFinal();
      return;
    }
    if (pool.length === 0) pool = shuffledMembers();
    const task = remaining.shift();
    const name = pool.pop();
    const index = members.indexOf(name);
    $('secondMessage').textContent = `正在抽「${task.name}」的兼任人選…`;
    spin(members, index, () => {
      assignments.push({ member: name, task, extra: true });
      $('secondMessage').textContent = `${task.name} → ${name}`;
      window.setTimeout(next, 650);
    });
  }
  next();
});

function showFinal() {
  showPanel('final', '05', '最終分工表');
  $('finalResults').replaceChildren(resultList(assignments));
  $('wheelMode').textContent = '分工完成';
  $('wheelCaption').textContent = `共 ${assignments.length} 項任務，${members.length} 位組員參與。`;
}

$('directFinalButton').addEventListener('click', showFinal);
$('resetButton').addEventListener('click', () => window.location.reload());

renderTasks();
