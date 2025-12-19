let isPaused = false;
let scrapingState = {
  isActive: false,
  currentPage: 0,
  totalPages: 0,
  currentJobIndex: 0,
  totalJobs: 0
};

// 监听来自popup的开始指令和暂停状态
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "startScraping") {
    console.log(`收到采集指令，准备采集 ${request.pages} 页...`);
    scrapingState.isActive = true;
    scrapingState.totalPages = request.pages;
    scrapeJobsByClicking(request.pages);
  } else if (request.action === "pauseStateChanged") {
    isPaused = request.isPaused;
    console.log(isPaused ? "采集已暂停" : "采集已恢复");
  }
});

// 处理字体反爬的薪资信息
function decodeSalary(salaryText) {
  // 如果已经是正常格式，直接返回
  if (/^\d+(-\d+)?K?$/.test(salaryText) || salaryText.includes('面议')) {
    return salaryText;
  }
  
  // 尝试从元素的计算样式或其他属性获取真实值
  // 这是一个通用的处理方法，因为字体映射会经常变化
  
  // 如果无法解码，返回原始文本并添加标记
  if (salaryText.length < 10 && salaryText !== '') {
    return `${salaryText}(需解码)`;
  }
  
  return salaryText || '未知薪资';
}

// 延时函数
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 等待直到取消暂停
async function waitUntilUnpaused() {
  while (isPaused && scrapingState.isActive) {
    await sleep(1000);
  }
}

// 等待元素出现
async function waitForElement(selector, timeout = 10000) {
  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    const element = document.querySelector(selector);
    if (element) {
      return element;
    }
    await sleep(100);
  }
  return null;
}

// 等待右侧详情面板更新完成
async function waitForDetailUpdate(expectedJobName, maxWait = 10000) {
  const startTime = Date.now();
  
  while (Date.now() - startTime < maxWait) {
    await waitUntilUnpaused();
    if (!scrapingState.isActive) return false;
    
    // 检查右侧详情面板的职位名称是否更新
    const detailBox = document.querySelector('.job-detail-box, .job-detail-container, .job-detail');
    if (detailBox) {
      const detailJobName = detailBox.querySelector('.job-name, .name, h1')?.textContent?.trim();
      if (detailJobName && detailJobName.includes(expectedJobName.split(/[\/\s]/)[0])) {
        console.log(`    -> 详情面板已更新: ${detailJobName}`);
        return true;
      }
    }
    
    await sleep(200);
  }
  
  console.log(`    -> 等待详情更新超时`);
  return false;
}

// 从右侧详情面板提取职位描述
function extractJobDescription() {
  // 首先尝试用户提供的精确选择器
  const specificDesc = document.querySelector('div.job-detail-box p.desc');
  if (specificDesc && specificDesc.textContent.trim().length > 10) {
    const description = specificDesc.textContent.trim()
      .replace(/\s+/g, ' ')  // 合并多个空白字符
      .replace(/\n\s*\n/g, '\n'); // 合并多个换行
    console.log(`    -> 找到描述 (用户指定选择器): ${description.length} 字符`);
    return description;
  }
  
  // 如果精确选择器不起作用，尝试其他选择器
  const detailBox = document.querySelector('.job-detail-box, .job-detail-container, .job-detail');
  if (!detailBox) {
    return "未找到详情面板";
  }
  
  // 尝试其他可能的职位描述选择器
  const descSelectors = [
    'p.desc',
    '.job-desc .text',
    '.job-detail-content .text', 
    '.job-description .text',
    '.desc-content .text',
    '.job-desc p',
    '.job-description p',
    '.desc p',
    '.job-detail p',
    '.detail-content',
    '.job-sec .text'
  ];
  
  for (const selector of descSelectors) {
    const element = detailBox.querySelector(selector);
    if (element && element.textContent.trim().length > 50) { // 确保描述有实际内容
      const description = element.textContent.trim()
        .replace(/\s+/g, ' ')  // 合并多个空白字符
        .replace(/\n\s*\n/g, '\n'); // 合并多个换行
      console.log(`    -> 找到描述 (${selector}): ${description.length} 字符`);
      return description;
    }
  }
  
  return "未找到职位描述";
}

// 从职位卡片提取基本信息
function extractJobSummary(card) {
  const jobData = {};
  
  // 职位名称
  const nameSelectors = ['.job-name', '.job-title', '.name'];
  for (const sel of nameSelectors) {
    const element = card.querySelector(sel);
    if (element) {
      jobData.jobName = element.textContent.trim();
      break;
    }
  }
  
  // 公司名称
  const companySelectors = ['.job-card-footer .boss-name', '.company-name', '.company-text', '.company'];
  for (const sel of companySelectors) {
    const element = card.querySelector(sel);
    if (element) {
      jobData.companyName = element.textContent.trim();
      break;
    }
  }
  
  // 薪资
  const salarySelectors = ['span.job-salary', '.salary', '.red'];
  for (const sel of salarySelectors) {
    const element = card.querySelector(sel);
    if (element) {
      const rawSalary = element.textContent.trim();
      jobData.salary = decodeSalary(rawSalary);
      console.log(`    -> 薪资解码: "${rawSalary}" -> "${jobData.salary}"`);
      break;
    }
  }
  
  // 其他信息
  const infoElements = card.querySelectorAll('.job-info li, .info-desc li, .tag-list li');
  const infoTexts = Array.from(infoElements).map(el => el.textContent.trim());
  
  jobData.experience = infoTexts.find(text => text.includes('年') || text.includes('经验')) || '';
  jobData.education = infoTexts.find(text => text.includes('本科') || text.includes('硕士') || text.includes('学历')) || '';
  jobData.city = infoTexts.find(text => !text.includes('年') && !text.includes('经验') && !text.includes('万') && text.length < 10) || '';
  
  return jobData;
}

// 主要的模拟点击采集函数
async function scrapeJobsByClicking(totalPages) {
  console.log(`当前页面URL: ${window.location.href}`);

  for (let page = 1; page <= totalPages; page++) {
    // 检查是否需要停止采集
    if (!scrapingState.isActive) {
      console.log("采集被手动停止");
      return;
    }
    
    await waitUntilUnpaused();
    if (!scrapingState.isActive) return;

    scrapingState.currentPage = page;
    console.log(`--- 开始处理第 ${page} 页 ---`);

    // 等待页面加载完成
    await sleep(2000);

    // 1. 获取当前页面上所有可见的职位卡片
    const jobCardSelectors = [
      '.job-card-wrapper',
      '.job-card-box', 
      '.job-list-box',
      '.job-primary',
      'li[ka="search_list"]'
    ];
    
    let jobCards = [];
    for (const selector of jobCardSelectors) {
      jobCards = Array.from(document.querySelectorAll(selector));
      if (jobCards.length > 0) {
        console.log(`使用选择器 ${selector} 找到 ${jobCards.length} 个职位卡片`);
        break;
      }
    }

    if (jobCards.length === 0) {
      console.log("当前页未找到职位卡片，结束采集。");
      break;
    }

    scrapingState.totalJobs = jobCards.length;

    // 更新进度信息
    chrome.runtime.sendMessage({
      action: "updateProgress",
      progress: {
        currentPage: page,
        current: 0,
        total: jobCards.length
      }
    });

    // 2. 依次点击每个职位卡片
    for (let i = 0; i < jobCards.length; i++) {
      // 检查暂停状态
      await waitUntilUnpaused();
      if (!scrapingState.isActive) return;

      scrapingState.currentJobIndex = i + 1;
      const card = jobCards[i];
      
      // 从卡片上提取摘要信息
      const jobSummary = extractJobSummary(card);
      const jobName = jobSummary.jobName || 'N/A';
      const companyName = jobSummary.companyName || 'N/A';
      
      console.log(`  > 正在处理: ${i + 1}/${jobCards.length} - ${jobName} (${companyName})`);

      // 更新进度
      chrome.runtime.sendMessage({
        action: "updateProgress",
        progress: {
          currentPage: page,
          current: i + 1,
          total: jobCards.length
        }
      });

      try {
        // 3. 模拟点击职位卡片
        console.log(`    -> 点击职位卡片`);
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await sleep(500);
        card.click();
        
        // 4. 等待右侧详情面板更新
        console.log(`    -> 等待详情面板更新...`);
        const detailUpdated = await waitForDetailUpdate(jobName);
        
        let jobDescription = "详情加载失败";
        if (detailUpdated) {
          // 5. 从右侧详情面板提取职位描述
          jobDescription = extractJobDescription();
        }
        
        // 6. 整合所有数据
        const fullJobData = {
          "职位名称": jobName,
          "薪资": jobSummary.salary || 'N/A',
          "城市": jobSummary.city || 'N/A', 
          "经验要求": jobSummary.experience || 'N/A',
          "学历要求": jobSummary.education || 'N/A',
          "公司名称": companyName,
          "公司行业": 'N/A', 
          "公司规模": 'N/A', 
          "职位描述": jobDescription
        };
        
        // 发送到后台存储
        chrome.runtime.sendMessage({ action: "storeJobData", data: fullJobData });
        console.log(`    ✅ 数据已保存: ${jobName}`);

      } catch (error) {
        console.error(`    ❌ 处理职位失败: ${jobName}`, error);
        
        // 保存基础数据
        const basicJobData = {
          "职位名称": jobName,
          "薪资": jobSummary.salary || 'N/A',
          "城市": jobSummary.city || 'N/A',
          "经验要求": jobSummary.experience || 'N/A', 
          "学历要求": jobSummary.education || 'N/A',
          "公司名称": companyName,
          "公司行业": 'N/A',
          "公司规模": 'N/A',
          "职位描述": `处理失败: ${error.message}`
        };
        
        chrome.runtime.sendMessage({ action: "storeJobData", data: basicJobData });
      }

      // 7. 随机延时，模拟人类操作
      await sleep(Math.random() * 2000 + 1500); // 1.5-3.5秒随机延时
    }
    
    console.log(`--- 第 ${page} 页处理完毕 ---`);
    
    // 8. 处理翻页
    if (page < totalPages) {
      console.log("--- 准备翻页 ---");
      
      // 寻找下一页按钮
      const nextPageSelectors = [
        '.options-pages .next',
        '.page .next',
        '.btn-next',
        'a[ka="search_list_next"]',
        '.next'
      ];
      
      let nextButton = null;
      for (const selector of nextPageSelectors) {
        nextButton = document.querySelector(selector);
        if (nextButton && !nextButton.classList.contains('disabled')) {
          console.log(`找到下一页按钮: ${selector}`);
          break;
        }
        nextButton = null;
      }
      
      if (nextButton) {
        console.log("点击下一页按钮");
        nextButton.scrollIntoView({ behavior: 'smooth' });
        await sleep(1000);
        nextButton.click();
        
        // 等待新页面加载
        await sleep(3000);
        console.log("页面跳转完成");
      } else {
        console.log("未找到下一页按钮或已是最后一页，结束采集");
        break;
      }
    }
  }
  
  console.log("所有页面采集完成！");
  scrapingState.isActive = false;
  chrome.runtime.sendMessage({ action: "scrapingFinished" });
}