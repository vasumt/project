// --- Tab Navigation ---
const tabs = document.querySelectorAll(".tab-link");
const panes = document.querySelectorAll(".tab-pane");

function clearTabs() {
  tabs.forEach(t => t.classList.remove("active"));
  panes.forEach(p => p.classList.remove("active"));
}

function showTab(tabId) {
  clearTabs();
  document.querySelector(`[data-tab='${tabId}']`).classList.add("active");
  document.getElementById(tabId).classList.add("active");
}

tabs.forEach(tab => {
  tab.addEventListener("click", () => {
    showTab(tab.dataset.tab);
    if (tab.dataset.tab === "balances") fetchBalances();
    if (tab.dataset.tab === "explorer") {
      fetchBlockchain();
      const mempoolDiv = document.getElementById('mempoolList');
      if (mempoolDiv) mempoolDiv.innerHTML = '';
    }
    if (tab.dataset.tab === "settings") fetchSettings();
    if (tab.dataset.tab === "mine") fetchMiningStats();
    // History tab no longer fetches with filters — always just show confirmed txns after mining
  });
});

// --- Notifications ---
const notificationPanel = document.getElementById('notificationLog');
const notificationList = document.getElementById('notificationList');
const clearNotificationsBtn = document.getElementById('clearNotifications');

function showNotificationPanel() {
  if (notificationPanel && notificationPanel.style.display === 'none') {
    notificationPanel.style.display = 'block';
  }
}

function addNotification(message) {
  if (!notificationList) return;
  const li = document.createElement('li');
  li.textContent = message;
  notificationList.appendChild(li);
  showNotificationPanel();
  notificationList.scrollTop = notificationList.scrollHeight;
}

clearNotificationsBtn?.addEventListener('click', () => {
  if (!notificationList) return;
  notificationList.innerHTML = '';
  if (notificationPanel) notificationPanel.style.display = 'none';
});

function notify(msg, time = 2000) {
  const notif = document.getElementById("notif");
  if (!notif) return;
  notif.innerText = msg;
  notif.style.display = "block";
  setTimeout(() => {
    notif.innerText = "";
    notif.style.display = "none";
  }, time);

  addNotification(msg);
}

// --- Send Form ---
const sendForm = document.querySelector('#send form');
if (sendForm) {
  sendForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const submitButton = sendForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    try {
      const formData = new FormData(sendForm);
      const res = await fetch(sendForm.action, {
        method: sendForm.method,
        body: formData,
      });
      const data = await res.json();

      if (data.success) {
        notify(data.message || "Transaction added to pending", 3500);
        fetchBalances();
        sendForm.reset();
      } else {
        notify(data.message || "Transaction failed.", 4000);
      }
    } catch {
      notify("Error sending transaction.", 4000);
    }

    submitButton.disabled = false;
  });
}

// --- Mine Form ---
const mineForm = document.querySelector('#mine form');
if (mineForm) {
  mineForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const submitButton = mineForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    try {
      const formData = new FormData(mineForm);
      const res = await fetch(mineForm.action, {
        method: mineForm.method,
        body: formData,
      });
      const data = await res.json();

      if (data.success) {
        notify(data.message || "Block mined successfully!", 3500);
        fetchMiningStats();
        fetchBalances();
        fetchBlockchain();
        // Refresh History tab - showing confirmed transactions only, no filters
        fetchTransactions();
        mineForm.reset();
      } else {
        notify(data.message || "Nothing to mine or mining failed.", 4000);
      }
    } catch {
      notify("Error during mining.", 4000);
    }

    submitButton.disabled = false;
  });
}

// --- Fetch Functions ---

async function fetchBalances() {
  try {
    const res = await fetch("/balances");
    const data = await res.json();
    let output = '<ul style="list-style:none;padding:0">';
    for (const [user, bal] of Object.entries(data)) {
      output += `<li><b>${user}</b>: <span style="color:#ffd700">${bal.toFixed(2)} SIM</span></li>`;
    }
    output += '</ul>';
    document.getElementById("balanceList").innerHTML = output;
  } catch {
    document.getElementById("balanceList").innerText = "Failed to load balances.";
  }
}

async function fetchBlockchain() {
  try {
    const res = await fetch("/chain");
    const data = await res.json();

    let output = `<table class="block-table"><tr>
      <th>#</th><th>Hash</th><th>Txns</th><th>Prev</th></tr>`;
    for (const block of data) {
      output += `<tr>
        <td><span class="block-link" data-index="${block.index}" style="color:#00e0ff;cursor:pointer">${block.index}</span></td>
        <td title="${block.hash}">${block.hash_preview}</td>
        <td>${block.transactions.length}</td>
        <td title="${block.previous_hash}">${block.previous_hash.substr(0, 10)}...</td>
      </tr>`;
    }
    output += '</table>';
    document.getElementById("blockchainView").innerHTML = output;

    document.querySelectorAll(".block-link").forEach(btn => {
      btn.onclick = async () => {
        const idx = btn.dataset.index;
        const resp = await fetch(`/block/${idx}`);
        const block = await resp.json();

        if (block.error) {
          document.getElementById("blockDetail").innerText = block.error;
        } else {
          let detail = `<div class="detail-box"><b>Block #${block.index}</b><br>
            Timestamp: ${block.timestamp}<br>
            Hash: <span style="word-break:break-word;">${block.hash}</span><br>
            Nonce: ${block.nonce}<br>
            Prev Hash: <span style="word-break:break-word;">${block.previous_hash}</span><br>
            <b>Transactions:</b><ul>`;
          for (const txn of block.transactions) {
            detail += `<li>${txn.sender} → ${txn.recipient} : ${txn.amount}</li>`;
          }
          detail += '</ul></div>';
          document.getElementById("blockDetail").innerHTML = detail;
        }
      };
    });

    document.getElementById("blockDetail").innerHTML = '';
  } catch {
    document.getElementById("blockchainView").innerText = "Failed to load blockchain.";
  }
}

// Fetch confirmed transactions for History tab — NO filters, always full list
async function fetchTransactions() {
  try {
    const res = await fetch('/transactions/confirmed');
    const data = await res.json();
    let output = '<ul style="list-style:none;padding-left:0">';
    if (!data.length) {
      output = '<p>No confirmed transactions yet.</p>';
    } else {
      for (const txn of data) {
        const label = txn.block !== null ? `#${txn.block}` : "Pending";
        output += `<li><b>[${label}]</b> ${txn.timestamp || ''}: <b>${txn.sender}</b> → <b>${txn.recipient}</b> : <b>${txn.amount}</b></li>`;
      }
      output += '</ul>';
    }
    document.getElementById("transactionList").innerHTML = output;
  } catch {
    document.getElementById("transactionList").innerText = "Failed to load transactions.";
  }
}

async function fetchMempool() {
  const mempoolDiv = document.getElementById('mempoolList');
  if (!mempoolDiv) return;
  mempoolDiv.textContent = 'Loading pending transactions…';
  try {
    const res = await fetch('/mempool');
    const txns = await res.json();
    if (!txns.length) {
      mempoolDiv.textContent = 'No pending transactions.';
      return;
    }
    let output = '<ul style="padding-left:18px">';
    for (const txn of txns) {
      const feeDisplay = txn.fee ? ` (Fee: ${txn.fee.toFixed(2)})` : '';
      const ts = txn.timestamp ? ` ${txn.timestamp}` : '';
      output += `<li><b>Pending</b>${ts}: <b>${txn.sender}</b> → <b>${txn.recipient}</b> : <b>${txn.amount.toFixed(2)}</b>${feeDisplay}</li>`;
    }
    output += '</ul>';
    mempoolDiv.innerHTML = output;
  } catch {
    mempoolDiv.textContent = 'Failed to load pending transactions.';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const mempoolBtn = document.getElementById('loadMempool');
  if (mempoolBtn) {
    mempoolBtn.addEventListener('click', e => {
      e.preventDefault();
      fetchMempool();
    });
  }
});

// Wallet generation and faucet claim
document.addEventListener('DOMContentLoaded', () => {
  const walletBtn = document.getElementById('genWalletBtn');
  const faucetBtn = document.getElementById('claimFaucetBtn');
  const senderInput = document.getElementById('send-sender');

  if (walletBtn && faucetBtn && senderInput) {
    faucetBtn.disabled = true;

    walletBtn.onclick = async () => {
      try {
        const resp = await fetch('/wallet/new');
        const data = await resp.json();
        senderInput.value = data.address;
        notify('Wallet generated!');
        faucetBtn.disabled = false;
      } catch {
        notify('Failed to generate wallet', 2500);
        faucetBtn.disabled = true;
      }
    };

    faucetBtn.onclick = async () => {
      if (!senderInput.value) {
        notify('Generate a wallet first', 2000);
        return;
      }
      try {
        const resp = await fetch('/wallet/faucet', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({address: senderInput.value})
        });
        const data = await resp.json();
        if (resp.ok) {
          notify(data.message || 'Faucet claimed!');
          fetchBalances();
        } else {
          notify(data.error || 'Faucet claim failed', 4000);
        }
      } catch {
        notify('Error during faucet claim', 4000);
      }
    };
  }
});

// Reset blockchain
const resetBtn = document.getElementById('resetBlockchainBtn');
if (resetBtn) {
  resetBtn.addEventListener('click', async e => {
    e.preventDefault();
    if (!confirm('Are you sure you want to RESET the blockchain and all data?')) return;

    const senderInput = document.getElementById('send-sender');
    const faucetBtn = document.getElementById('claimFaucetBtn');

    try {
      const resp = await fetch('/reset', {method: 'POST'});
      const data = await resp.json();

      if (resp.ok) {
        notify(data.message || 'Blockchain reset successfully', 4000);
        await fetchBalances();
        await fetchBlockchain();
        if (senderInput) senderInput.value = '';
        if (faucetBtn) faucetBtn.disabled = true;
        const recipientInput = document.querySelector('input[name="recipient"]');
        if (recipientInput) recipientInput.value = '';
        const amountInput = document.querySelector('input[name="amount"]');
        if (amountInput) amountInput.value = '';
        const miningStats = document.getElementById('miningStats');
        if (miningStats) miningStats.textContent = 'Loading...';
      } else {
        notify(data.error || 'Blockchain reset failed', 4000);
      }
    } catch {
      notify('Error resetting blockchain', 4000);
    }
  });
}

// Settings
async function fetchSettings() {
  try {
    const resp = await fetch('/config');
    const data = await resp.json();
    document.getElementById('reward').value = data.reward;
    document.getElementById('difficulty').value = data.difficulty;
  } catch {}
}

const updateBtn = document.getElementById('updateConfig');
if (updateBtn) {
  updateBtn.addEventListener('click', async e => {
    e.preventDefault();
    try {
      const resp = await fetch('/config', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          reward: parseFloat(document.getElementById('reward').value),
          difficulty: parseInt(document.getElementById('difficulty').value),
        }),
      });
      const data = await resp.json();
      notify(data.message || 'Config updated');
      fetchSettings();
    } catch {
      notify('Failed to update config', 4000);
    }
  });
}

const validityBtn = document.getElementById('checkValidity');
if (validityBtn) {
  validityBtn.addEventListener('click', async e => {
    e.preventDefault();
    try {
      const resp = await fetch('/validity');
      const data = await resp.json();
      const statusElem = document.getElementById('validStatus');
      statusElem.textContent = data.message || 'Status unknown';
      statusElem.style.color = data.valid ? 'green' : 'red';
      notify(data.message || 'Blockchain status updated', 4000);
    } catch {
      notify('Failed to check blockchain validity', 4000);
    }
  });
}

// Mining stats
async function fetchMiningStats() {
  const elem = document.getElementById('miningStats');
  if (!elem) return;
  try {
    const resp = await fetch('/mining_stats');
    const data = await resp.json();
    elem.innerHTML = `
      <b>Mining Stats:</b><br>
      Last Block Mining Time: <span style="color:#ffd700">${data.last_mining_time}s</span><br>
      Avg Nonce per Block: <span style="color:#ffd700">${data.avg_nonce}</span><br>
      Difficulty: <span style="color:#ffd700">${data.difficulty}</span><br>
      Reward: <span style="color:#ffd700">${data.reward}</span>
    `;
  } catch {
    elem.textContent = 'Failed to load mining stats.';
  }
}

// Theme toggle
const themeToggleBtn = document.getElementById('themeToggleBtn');
function setTheme(theme) {
  if (theme === 'light') {
    document.body.classList.add('light-theme');
    document.body.classList.remove('dark-theme');
    if (themeToggleBtn) themeToggleBtn.textContent = '🌙';
  } else {
    document.body.classList.add('dark-theme');
    document.body.classList.remove('light-theme');
    if (themeToggleBtn) themeToggleBtn.textContent = '🌞';
  }
  localStorage.setItem('theme', theme);
}
if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    const isLight = document.body.classList.contains('light-theme');
    setTheme(isLight ? 'dark' : 'light');
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const savedTheme = localStorage.getItem('theme');
  setTheme(savedTheme ? savedTheme : 'dark');

  fetchBalances();
  fetchBlockchain();
  fetchMiningStats();
  // Do NOT call fetchTransactions here; refresh history only after mining
});
