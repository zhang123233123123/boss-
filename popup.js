document.addEventListener('DOMContentLoaded', () => {
  const startButton = document.getElementById('startScraping');
  const downloadButton = document.getElementById('downloadData');
  const pauseResumeButton = document.getElementById('pauseResume');
  const clearButton = document.getElementById('clearData');
  const previewButton = document.getElementById('previewData');
  const testDataButton = document.getElementById('testData');
  const statusDiv = document.getElementById('status');
  const pagesInput = document.getElementById('pages');
  const progressBar = document.getElementById('progress-bar');
  const progressDiv = document.getElementById('progress');
  const progressText = document.getElementById('progress-text');

  // 更新状态显示
  function updateStatus() {
    chrome.storage.local.get(['jobData', 'isScraping', 'isPaused', 'scrapingProgress'], (result) => {
      const jobCount = result.jobData ? result.jobData.length : 0;
      const progress = result.scrapingProgress || {};
      
      if (result.isScraping) {
        if (result.isPaused) {
          statusDiv.textContent = `已暂停: 已采集 ${jobCount} 条`;
          startButton.disabled = false;
          pauseResumeButton.textContent = '恢复采集';
          pauseResumeButton.style.display = 'block';
          progressDiv.style.display = 'block';
        } else {
          statusDiv.textContent = `采集中... 已存 ${jobCount} 条`;
          startButton.disabled = true;
          pauseResumeButton.textContent = '暂停采集';
          pauseResumeButton.style.display = 'block';
          progressDiv.style.display = 'block';
        }
        
        // 更新进度条
        if (progress.current && progress.total) {
          const percentage = Math.round((progress.current / progress.total) * 100);
          progressBar.style.width = percentage + '%';
          progressText.textContent = `第 ${progress.currentPage} 页 ${progress.current}/${progress.total} (${percentage}%)`;
        }
      } else {
        statusDiv.textContent = `状态: 已暂停，共 ${jobCount} 条数据`;
        startButton.disabled = false;
        pauseResumeButton.style.display = 'none';
        progressDiv.style.display = 'none';
        progressBar.style.width = '0%';
        progressText.textContent = '';
      }
    });
  }
  
  // 启动按钮
  startButton.addEventListener('click', async () => {
    let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const pagesToScrape = parseInt(pagesInput.value, 10);

    if (tab && tab.url.includes("zhipin.com")) {
      chrome.storage.local.set({ isScraping: true, isPaused: false });
      updateStatus();
      // 向content_script发送开始指令
      chrome.tabs.sendMessage(tab.id, { 
        action: "startScraping",
        pages: pagesToScrape 
      });
    } else {
      statusDiv.textContent = "请先打开BOSS直聘页面";
    }
  });

  // 暂停/恢复按钮
  pauseResumeButton.addEventListener('click', () => {
    chrome.storage.local.get(['isPaused'], (result) => {
      const newPausedState = !result.isPaused;
      chrome.storage.local.set({ isPaused: newPausedState });
      chrome.runtime.sendMessage({ 
        action: "togglePause", 
        isPaused: newPausedState 
      });
      updateStatus();
    });
  });

  // 简化的导出按钮 - 直接在popup中处理下载
  downloadButton.addEventListener('click', () => {
    chrome.storage.local.get(['jobData'], (result) => {
      if (!result.jobData || result.jobData.length === 0) {
        alert('暂无数据可导出');
        return;
      }
      
      try {
        // 直接在popup中生成和下载文件
        const exportData = {
          exportTime: new Date().toLocaleString('zh-CN'),
          totalCount: result.jobData.length,
          data: result.jobData
        };
        
        const jsonString = JSON.stringify(exportData, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const timestamp = new Date().toISOString().slice(0,19).replace(/[:\-]/g,'').replace('T','_');
        
        // 创建下载链接
        const a = document.createElement('a');
        a.href = url;
        a.download = `Boss直聘职位数据_${timestamp}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        console.log(`数据导出成功，共${result.jobData.length}条数据`);
        
      } catch (error) {
        console.error('导出失败:', error);
        alert('导出失败，请查看控制台错误信息');
      }
    });
  });

  // 预览按钮 - 简化版预览
  previewButton.addEventListener('click', () => {
    chrome.storage.local.get(['jobData'], (result) => {
      if (!result.jobData || result.jobData.length === 0) {
        alert('暂无数据可预览');
        return;
      }
      
      // 创建简洁的预览页面
      const previewData = result.jobData;
      let previewHtml = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>BOSS直聘采集数据预览</title>
            <style>
              body { font-family: Arial, sans-serif; margin: 20px; line-height: 1.6; }
              .header { text-align: center; margin-bottom: 30px; padding-bottom: 20px; border-bottom: 3px solid #4CAF50; }
              h1 { color: #333; margin-bottom: 10px; }
              table { border-collapse: collapse; width: 100%; margin-top: 20px; }
              th, td { border: 1px solid #ddd; padding: 12px; text-align: left; word-wrap: break-word; }
              th { background-color: #4CAF50; color: white; font-weight: bold; position: sticky; top: 0; }
              tr:nth-child(even) { background-color: #f9f9f9; }
              tr:hover { background-color: #f5f5f5; }
              .summary { background-color: #e7f3ff; padding: 15px; margin-bottom: 20px; border-radius: 8px; }
              .job-desc { max-width: 300px; max-height: 100px; overflow-y: auto; font-size: 12px; }
              .stats { display: flex; justify-content: space-around; margin-bottom: 20px; }
              .stat-item { text-align: center; }
              .stat-number { font-size: 24px; font-weight: bold; color: #4CAF50; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>📊 BOSS直聘职位采集数据预览</h1>
            </div>
            
            <div class="summary">
              <div class="stats">
                <div class="stat-item">
                  <div class="stat-number">${result.jobData.length}</div>
                  <div>总职位数</div>
                </div>
                <div class="stat-item">
                  <div class="stat-number">${new Set(result.jobData.map(job => job['公司名称'])).size}</div>
                  <div>公司数量</div>
                </div>
                <div class="stat-item">
                  <div class="stat-number">${new Set(result.jobData.map(job => job['城市'])).size}</div>
                  <div>城市数量</div>
                </div>
              </div>
              <p><strong>生成时间：</strong>${new Date().toLocaleString('zh-CN')}</p>
              <p style="color: #666; font-style: italic;">💡 提示：返回扩展界面使用导出功能保存数据</p>
            </div>
            
            <table>
              <tr>
                <th>序号</th>
                <th>职位名称</th>
                <th>薪资</th>
                <th>城市</th>
                <th>公司名称</th>
                <th>公司行业</th>
                <th>公司规模</th>
                <th>经验要求</th>
                <th>学历要求</th>
                <th>职位描述</th>
              </tr>
      `;
      
      previewData.forEach((job, index) => {
        previewHtml += `
          <tr>
            <td>${index + 1}</td>
            <td><strong>${job['职位名称'] || ''}</strong></td>
            <td><span style="color: #ff6600; font-weight: bold;">${job['薪资'] || ''}</span></td>
            <td>${job['城市'] || ''}</td>
            <td>${job['公司名称'] || ''}</td>
            <td>${job['公司行业'] || ''}</td>
            <td>${job['公司规模'] || ''}</td>
            <td>${job['经验要求'] || ''}</td>
            <td>${job['学历要求'] || ''}</td>
            <td><div class="job-desc">${job['职位描述'] || ''}</div></td>
          </tr>
        `;
      });
      
      previewHtml += `
            </table>
          </body>
        </html>
      `;
      
      // 创建blob并打开新窗口
      const blob = new Blob([previewHtml], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    });
  });
  
  // 测试数据按钮
  testDataButton.addEventListener('click', () => {
    const testData = [
      {
        "职位名称": "前端工程师",
        "薪资": "15-25K",
        "城市": "北京",
        "经验要求": "3-5年",
        "学历要求": "本科",
        "公司名称": "字节跳动",
        "公司行业": "互联网",
        "公司规模": "1000-5000人",
        "职位描述": "负责前端页面开发，使用Vue.js/React等技术栈"
      },
      {
        "职位名称": "Java开发工程师",
        "薪资": "20-35K",
        "城市": "上海",
        "经验要求": "5-10年",
        "学历要求": "本科",
        "公司名称": "阿里巴巴",
        "公司行业": "互联网",
        "公司规模": "10000人以上",
        "职位描述": "负责后端服务开发，Spring Boot微服务架构"
      }
    ];
    
    chrome.storage.local.set({ jobData: testData }, () => {
      updateStatus();
      alert('测试数据已添加，可以测试导出功能了');
    });
  });
  
  // 清空数据按钮
  clearButton.addEventListener('click', () => {
    if (confirm('确定要清空所有采集的数据吗？')) {
      chrome.runtime.sendMessage({ action: "clearData" });
    }
  });

  // 监听后台脚本发来的状态更新
  chrome.runtime.onMessage.addListener((request) => {
    if (request.action === "updateStatus" || request.action === "updateProgress") {
      updateStatus();
    }
  });

  // 初始化状态
  updateStatus();
}); 