// 初始化存储
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ 
    jobData: [], 
    isScraping: false, 
    isPaused: false,
    scrapingProgress: { current: 0, total: 0, currentPage: 0 }
  });
});

// 监听来自content_script和popup的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Background收到消息:', request);
  
  if (request.action === "storeJobData") {
    // 存储从content_script发来的单条职位数据
    chrome.storage.local.get('jobData', (result) => {
      const newData = [...(result.jobData || []), request.data];
      chrome.storage.local.set({ jobData: newData }, () => {
        // 通知popup更新状态
        chrome.runtime.sendMessage({ action: "updateStatus" });
      });
    });
  } else if (request.action === "updateProgress") {
    // 更新进度信息
    chrome.storage.local.set({ scrapingProgress: request.progress }, () => {
      chrome.runtime.sendMessage({ action: "updateProgress" });
    });
  } else if (request.action === "scrapingFinished") {
    // 爬取完成，更新状态
    chrome.storage.local.set({ 
      isScraping: false,
      isPaused: false,
      scrapingProgress: { current: 0, total: 0, currentPage: 0 }
    }, () => {
      chrome.runtime.sendMessage({ action: "updateStatus" });
    });
  } else if (request.action === "togglePause") {
    // 处理暂停/恢复
    chrome.runtime.sendMessage({ 
      action: "pauseStateChanged", 
      isPaused: request.isPaused 
    });
  } else if (request.action === "downloadCsv") {
    console.log('开始执行CSV下载');
    downloadCsv();
  } else if (request.action === "downloadExcel") {
    console.log('开始执行Excel下载');
    downloadExcel();
  } else if (request.action === "downloadJson") {
    console.log('开始执行JSON下载');
    downloadJson();
  } else if (request.action === "downloadPdf") {
    console.log('开始执行PDF下载');
    downloadPdf();
  } else if (request.action === "downloadFromPreview") {
    // 处理来自预览页面的下载请求
    console.log('从预览页面收到下载请求:', request.format);
    handlePreviewDownload(request.format, request.data);
  } else if (request.action === "clearData") {
    // 处理清空数据的请求
    chrome.storage.local.set({ 
      jobData: [], 
      isScraping: false,
      isPaused: false,
      scrapingProgress: { current: 0, total: 0, currentPage: 0 }
    }, () => {
      chrome.runtime.sendMessage({ action: "updateStatus" });
    });
  }
  
  // 返回true表示异步响应
  return true;
});

function downloadCsv() {
  chrome.storage.local.get('jobData', (result) => {
    if (!result.jobData || result.jobData.length === 0) {
      console.log("没有数据可供下载。");
      // 通知用户没有数据
      chrome.runtime.sendMessage({ action: "showMessage", message: "暂无数据可导出" });
      return;
    }

    try {
      const data = result.jobData;
      const header = Object.keys(data[0]);
      const csvRows = [header.join(',')];

      data.forEach(row => {
        const values = header.map(fieldName => {
          const escaped = ('' + (row[fieldName] || '')).replace(/"/g, '""').replace(/\n/g, ' ');
          return `"${escaped}"`;
        });
        csvRows.push(values.join(','));
      });

      const csvString = csvRows.join('\n');
      const blob = new Blob(["\uFEFF" + csvString], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      
      const now = new Date();
      const timestamp = now.toISOString().slice(0,19).replace(/[:\-]/g,'').replace('T','_');
      
      chrome.downloads.download({
        url: url,
        filename: `Boss直聘职位数据_${timestamp}.csv`
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('下载失败:', chrome.runtime.lastError);
        } else {
          console.log(`CSV导出成功，共${data.length}条数据`);
        }
      });
    } catch (error) {
      console.error('CSV导出错误:', error);
    }
  });
}

function downloadExcel() {
  chrome.storage.local.get('jobData', (result) => {
    if (!result.jobData || result.jobData.length === 0) {
      console.log("没有数据可供下载。");
      return;
    }

    try {
      const data = result.jobData;
      const header = Object.keys(data[0]);
      
      // 创建Excel格式的XML内容
      let xmlContent = '<?xml version="1.0" encoding="UTF-8"?>\n';
      xmlContent += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
      xmlContent += '<Worksheet ss:Name="职位数据">\n<Table>\n';
      
      // 添加表头
      xmlContent += '<Row>\n';
      header.forEach(col => {
        xmlContent += `<Cell><Data ss:Type="String">${escapeXml(col)}</Data></Cell>\n`;
      });
      xmlContent += '</Row>\n';
      
      // 添加数据行
      data.forEach(row => {
        xmlContent += '<Row>\n';
        header.forEach(fieldName => {
          const cellValue = (row[fieldName] || '').toString().replace(/\n/g, ' ');
          xmlContent += `<Cell><Data ss:Type="String">${escapeXml(cellValue)}</Data></Cell>\n`;
        });
        xmlContent += '</Row>\n';
      });
      
      xmlContent += '</Table>\n</Worksheet>\n</Workbook>';
      
      const blob = new Blob([xmlContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      
      const now = new Date();
      const timestamp = now.toISOString().slice(0,19).replace(/[:\-]/g,'').replace('T','_');
      
      chrome.downloads.download({
        url: url,
        filename: `Boss直聘职位数据_${timestamp}.xls`
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('下载失败:', chrome.runtime.lastError);
        } else {
          console.log(`Excel导出成功，共${data.length}条数据`);
        }
      });
    } catch (error) {
      console.error('Excel导出错误:', error);
    }
  });
}

function downloadJson() {
  chrome.storage.local.get('jobData', (result) => {
    if (!result.jobData || result.jobData.length === 0) {
      console.log("没有数据可供下载。");
      return;
    }

    try {
      const exportData = {
        exportTime: new Date().toLocaleString('zh-CN'),
        totalCount: result.jobData.length,
        data: result.jobData
      };
      
      const jsonString = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      
      const now = new Date();
      const timestamp = now.toISOString().slice(0,19).replace(/[:\-]/g,'').replace('T','_');
      
      chrome.downloads.download({
        url: url,
        filename: `Boss直聘职位数据_${timestamp}.json`
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('下载失败:', chrome.runtime.lastError);
        } else {
          console.log(`JSON导出成功，共${result.jobData.length}条数据`);
        }
      });
    } catch (error) {
      console.error('JSON导出错误:', error);
    }
  });
}

function downloadPdf() {
  chrome.storage.local.get('jobData', (result) => {
    if (!result.jobData || result.jobData.length === 0) {
      console.log("没有数据可供下载。");
      return;
    }

    try {
      const data = result.jobData;
      
      // 统计信息
      const stats = {
        total: data.length,
        companies: new Set(data.map(job => job['公司名称'])).size,
        cities: new Set(data.map(job => job['城市'])).size,
        industries: new Set(data.map(job => job['公司行业'])).size
      };
      
      // 创建详细的HTML报告
      let htmlContent = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>BOSS直聘职位数据分析报告</title>
            <style>
              body { font-family: 'Microsoft YaHei', 'PingFang SC', Arial, sans-serif; margin: 20px; line-height: 1.6; color: #333; }
              .header { text-align: center; margin-bottom: 30px; border-bottom: 3px solid #4CAF50; padding-bottom: 20px; }
              h1 { color: #2c3e50; font-size: 28px; margin-bottom: 10px; }
              .subtitle { color: #7f8c8d; font-size: 16px; }
              .stats-container { display: flex; justify-content: space-around; margin: 30px 0; padding: 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 10px; }
              .stat-card { background: white; padding: 15px; border-radius: 8px; text-align: center; box-shadow: 0 2px 5px rgba(0,0,0,0.1); min-width: 100px; }
              .stat-number { font-size: 24px; font-weight: bold; color: #4CAF50; margin-bottom: 5px; }
              .stat-label { font-size: 12px; color: #666; text-transform: uppercase; }
              table { border-collapse: collapse; width: 100%; margin: 20px 0; font-size: 12px; }
              th, td { border: 1px solid #ddd; padding: 8px; text-align: left; vertical-align: top; }
              th { background: linear-gradient(135deg, #4CAF50, #45a049); color: white; font-weight: bold; position: sticky; top: 0; }
              tr:nth-child(even) { background-color: #f8f9fa; }
              tr:hover { background-color: #e8f5e8; }
              .job-title { font-weight: bold; color: #2c3e50; }
              .salary { color: #e74c3c; font-weight: bold; }
              .company { color: #3498db; }
              .job-desc { max-width: 200px; max-height: 60px; overflow: hidden; font-size: 10px; line-height: 1.3; }
              .footer { margin-top: 50px; text-align: center; color: #95a5a6; font-size: 12px; border-top: 1px solid #ecf0f1; padding-top: 20px; }
              .page-break { page-break-after: always; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>📊 BOSS直聘职位数据分析报告</h1>
              <div class="subtitle">数据采集时间: ${new Date().toLocaleString('zh-CN')}</div>
            </div>
            
            <div class="stats-container">
              <div class="stat-card">
                <div class="stat-number">${stats.total}</div>
                <div class="stat-label">职位总数</div>
              </div>
              <div class="stat-card">
                <div class="stat-number">${stats.companies}</div>
                <div class="stat-label">公司数量</div>
              </div>
              <div class="stat-card">
                <div class="stat-number">${stats.cities}</div>
                <div class="stat-label">城市分布</div>
              </div>
              <div class="stat-card">
                <div class="stat-number">${stats.industries}</div>
                <div class="stat-label">行业分布</div>
              </div>
            </div>
            
            <table>
              <thead>
                <tr>
                  <th style="width: 40px;">序号</th>
                  <th style="width: 120px;">职位名称</th>
                  <th style="width: 80px;">薪资</th>
                  <th style="width: 60px;">城市</th>
                  <th style="width: 100px;">公司名称</th>
                  <th style="width: 80px;">公司行业</th>
                  <th style="width: 70px;">公司规模</th>
                  <th style="width: 60px;">经验</th>
                  <th style="width: 60px;">学历</th>
                  <th>职位描述</th>
                </tr>
              </thead>
              <tbody>
      `;
      
      data.forEach((job, index) => {
        // 每50条记录添加一个分页符
        const pageBreak = (index > 0 && index % 50 === 0) ? ' class="page-break"' : '';
        
        htmlContent += `
          <tr${pageBreak}>
            <td>${index + 1}</td>
            <td><div class="job-title">${job['职位名称'] || ''}</div></td>
            <td><div class="salary">${job['薪资'] || ''}</div></td>
            <td>${job['城市'] || ''}</td>
            <td><div class="company">${job['公司名称'] || ''}</div></td>
            <td>${job['公司行业'] || ''}</td>
            <td>${job['公司规模'] || ''}</td>
            <td>${job['经验要求'] || ''}</td>
            <td>${job['学历要求'] || ''}</td>
            <td><div class="job-desc">${(job['职位描述'] || '').substring(0, 100)}${(job['职位描述'] || '').length > 100 ? '...' : ''}</div></td>
          </tr>
        `;
      });
      
      htmlContent += `
              </tbody>
            </table>
            
            <div class="footer">
              <p>📈 此报告由 BOSS直聘职位采集器 自动生成</p>
              <p>数据来源: zhipin.com | 报告生成时间: ${new Date().toLocaleString('zh-CN')}</p>
              <p>共采集 ${data.length} 个职位，覆盖 ${stats.companies} 家公司</p>
            </div>
          </body>
        </html>
      `;
      
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      
      const now = new Date();
      const timestamp = now.toISOString().slice(0,19).replace(/[:\-]/g,'').replace('T','_');
      
      chrome.downloads.download({
        url: url,
        filename: `Boss直聘职位数据报告_${timestamp}.html`
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('下载失败:', chrome.runtime.lastError);
        } else {
          console.log(`HTML报告导出成功，共${data.length}条数据`);
        }
      });
    } catch (error) {
      console.error('报告导出错误:', error);
    }
  });
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 处理预览页面的下载请求
function handlePreviewDownload(format, data) {
  if (!data || data.length === 0) {
    console.log("没有数据可供下载。");
    return;
  }

  const timestamp = new Date().toISOString().slice(0,19).replace(/[:\-]/g,'').replace('T','_');

  try {
    switch (format) {
      case 'csv':
        downloadPreviewCsv(data, timestamp);
        break;
      case 'excel':
        downloadPreviewExcel(data, timestamp);
        break;
      case 'json':
        downloadPreviewJson(data, timestamp);
        break;
      case 'html':
        downloadPreviewHtml(data, timestamp);
        break;
    }
  } catch (error) {
    console.error('预览下载错误:', error);
  }
}

function downloadPreviewCsv(data, timestamp) {
  const header = Object.keys(data[0]);
  const csvRows = [header.join(',')];
  
  data.forEach(row => {
    const values = header.map(fieldName => {
      const escaped = ('' + (row[fieldName] || '')).replace(/"/g, '""').replace(/\n/g, ' ');
      return `"${escaped}"`;
    });
    csvRows.push(values.join(','));
  });
  
  const csvString = csvRows.join('\n');
  const blob = new Blob(["\uFEFF" + csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  chrome.downloads.download({
    url: url,
    filename: `Boss直聘职位数据_${timestamp}.csv`
  }, (downloadId) => {
    if (chrome.runtime.lastError) {
      console.error('CSV下载失败:', chrome.runtime.lastError);
    } else {
      console.log(`CSV导出成功，共${data.length}条数据`);
    }
  });
}

function downloadPreviewExcel(data, timestamp) {
  const header = Object.keys(data[0]);
  
  let xmlContent = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xmlContent += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
  xmlContent += '<Worksheet ss:Name="职位数据">\n<Table>\n';
  
  xmlContent += '<Row>\n';
  header.forEach(col => {
    xmlContent += `<Cell><Data ss:Type="String">${escapeXml(col)}</Data></Cell>\n`;
  });
  xmlContent += '</Row>\n';
  
  data.forEach(row => {
    xmlContent += '<Row>\n';
    header.forEach(fieldName => {
      const cellValue = (row[fieldName] || '').toString().replace(/\n/g, ' ');
      xmlContent += `<Cell><Data ss:Type="String">${escapeXml(cellValue)}</Data></Cell>\n`;
    });
    xmlContent += '</Row>\n';
  });
  
  xmlContent += '</Table>\n</Worksheet>\n</Workbook>';
  
  const blob = new Blob([xmlContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  chrome.downloads.download({
    url: url,
    filename: `Boss直聘职位数据_${timestamp}.xls`
  }, (downloadId) => {
    if (chrome.runtime.lastError) {
      console.error('Excel下载失败:', chrome.runtime.lastError);
    } else {
      console.log(`Excel导出成功，共${data.length}条数据`);
    }
  });
}

function downloadPreviewJson(data, timestamp) {
  const exportData = {
    exportTime: new Date().toLocaleString('zh-CN'),
    totalCount: data.length,
    data: data
  };
  
  const jsonString = JSON.stringify(exportData, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  chrome.downloads.download({
    url: url,
    filename: `Boss直聘职位数据_${timestamp}.json`
  }, (downloadId) => {
    if (chrome.runtime.lastError) {
      console.error('JSON下载失败:', chrome.runtime.lastError);
    } else {
      console.log(`JSON导出成功，共${data.length}条数据`);
    }
  });
}

function downloadPreviewHtml(data, timestamp) {
  const stats = {
    total: data.length,
    companies: new Set(data.map(job => job['公司名称'])).size,
    cities: new Set(data.map(job => job['城市'])).size,
    industries: new Set(data.map(job => job['公司行业'])).size
  };
  
  let htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8">
        <title>BOSS直聘职位数据分析报告</title>
        <style>
          body { font-family: 'Microsoft YaHei', Arial, sans-serif; margin: 20px; line-height: 1.6; color: #333; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 3px solid #4CAF50; padding-bottom: 20px; }
          h1 { color: #2c3e50; font-size: 28px; margin-bottom: 10px; }
          .stats-container { display: flex; justify-content: space-around; margin: 30px 0; padding: 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 10px; }
          .stat-card { background: white; padding: 15px; border-radius: 8px; text-align: center; box-shadow: 0 2px 5px rgba(0,0,0,0.1); min-width: 100px; }
          .stat-number { font-size: 24px; font-weight: bold; color: #4CAF50; margin-bottom: 5px; }
          .stat-label { font-size: 12px; color: #666; }
          table { border-collapse: collapse; width: 100%; margin: 20px 0; font-size: 12px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; vertical-align: top; }
          th { background: linear-gradient(135deg, #4CAF50, #45a049); color: white; font-weight: bold; }
          tr:nth-child(even) { background-color: #f8f9fa; }
          .job-title { font-weight: bold; color: #2c3e50; }
          .salary { color: #e74c3c; font-weight: bold; }
          .company { color: #3498db; }
          .footer { margin-top: 30px; text-align: center; color: #95a5a6; font-size: 12px; border-top: 1px solid #ecf0f1; padding-top: 20px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>📊 BOSS直聘职位数据分析报告</h1>
        </div>
        
        <div class="stats-container">
          <div class="stat-card">
            <div class="stat-number">${stats.total}</div>
            <div class="stat-label">职位总数</div>
          </div>
          <div class="stat-card">
            <div class="stat-number">${stats.companies}</div>
            <div class="stat-label">公司数量</div>
          </div>
          <div class="stat-card">
            <div class="stat-number">${stats.cities}</div>
            <div class="stat-label">城市分布</div>
          </div>
          <div class="stat-card">
            <div class="stat-number">${stats.industries}</div>
            <div class="stat-label">行业分布</div>
          </div>
        </div>
        
        <table>
          <tr>
            <th>序号</th><th>职位名称</th><th>薪资</th><th>城市</th><th>公司名称</th><th>公司行业</th><th>公司规模</th><th>经验</th><th>学历</th><th>职位描述</th>
          </tr>`;
  
  data.forEach((job, index) => {
    htmlContent += `
      <tr>
        <td>${index + 1}</td>
        <td><div class="job-title">${job['职位名称'] || ''}</div></td>
        <td><div class="salary">${job['薪资'] || ''}</div></td>
        <td>${job['城市'] || ''}</td>
        <td><div class="company">${job['公司名称'] || ''}</div></td>
        <td>${job['公司行业'] || ''}</td>
        <td>${job['公司规模'] || ''}</td>
        <td>${job['经验要求'] || ''}</td>
        <td>${job['学历要求'] || ''}</td>
        <td>${(job['职位描述'] || '').substring(0, 100)}${(job['职位描述'] || '').length > 100 ? '...' : ''}</td>
      </tr>
    `;
  });
  
  htmlContent += `
        </table>
        <div class="footer">
          <p>📈 此报告由 BOSS直聘职位采集器 自动生成</p>
          <p>数据来源: zhipin.com | 报告生成时间: ${new Date().toLocaleString('zh-CN')}</p>
        </div>
      </body>
    </html>
  `;
  
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  chrome.downloads.download({
    url: url,
    filename: `Boss直聘职位数据报告_${timestamp}.html`
  }, (downloadId) => {
    if (chrome.runtime.lastError) {
      console.error('HTML下载失败:', chrome.runtime.lastError);
    } else {
      console.log(`HTML报告导出成功，共${data.length}条数据`);
    }
  });
} 