// content.js - injected into LinkedIn saved posts page

// Listen for messages from popup or background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'autoScroll') {
    autoScrollAndCollect().then(sendResponse);
    return true;
  }
  if (message.action === 'getPostCount') {
    const count = countVisiblePosts();
    sendResponse({ count });
  }
});

function countVisiblePosts() {
  const selectors = [
    'li.reusable-search__result-container',
    '.scaffold-finite-scroll__content li',
    '.occludable-update',
    '[class*="result-container"]'
  ];
  for (const sel of selectors) {
    const els = document.querySelectorAll(sel);
    if (els.length > 0) return els.length;
  }
  return 0;
}

async function autoScrollAndCollect() {
  return new Promise((resolve) => {
    let lastCount = 0;
    let sameCountTimes = 0;
    const maxSame = 5;

    const scroll = () => {
      window.scrollTo(0, document.body.scrollHeight);
      
      setTimeout(() => {
        const count = countVisiblePosts();
        if (count === lastCount) {
          sameCountTimes++;
        } else {
          sameCountTimes = 0;
          lastCount = count;
        }

        if (sameCountTimes >= maxSame) {
          resolve({ done: true, count: lastCount });
        } else {
          scroll();
        }
      }, 1500);
    };

    scroll();
  });
}

// Add a subtle indicator that the extension is active
const indicator = document.createElement('div');
indicator.style.cssText = `
  position: fixed;
  bottom: 16px;
  right: 16px;
  background: #0A66C2;
  color: white;
  font-family: -apple-system, sans-serif;
  font-size: 11px;
  padding: 6px 12px;
  border-radius: 20px;
  z-index: 9999;
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;
`;
indicator.textContent = '📄 LinkedIn PDF Plugin actif';
document.body.appendChild(indicator);

// Flash the indicator briefly
setTimeout(() => { indicator.style.opacity = '1'; }, 500);
setTimeout(() => { indicator.style.opacity = '0'; }, 3000);
