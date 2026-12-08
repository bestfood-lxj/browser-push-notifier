
```mermaid
flowchart TD
    subgraph 数据与业务
      ReminderDO --操作/数据--> ReminderRecord
      ReminderDO --方法--> Alarm[.alarm()]
      ReminderDO --方法--> GetAll[.getAllReminders()]
      ReminderDO --方法--> Purge[.purgeExpiredSubscription()]
      ReminderDO --方法--> Reschedule[.rescheduleAlarm()]
    end

    subgraph API服务
      FetchAPI[fetch()] --分发--> HandleCreate[.handleCreate()]
      FetchAPI --分发--> HandleUpdate[.handleUpdate()]
      FetchAPI --分发--> HandleDelete[.handleDelete()]
      FetchAPI --分发--> HandleList[.handleList()]
      FetchAPI --响应--> JsonResp[jsonResponse()]
      FetchAPI --校验--> IsAuth[isAuthorized()]
      FetchAPI --依赖--> ReminderDO
      FetchAPI --依赖--> Env
    end

    subgraph 前端
      IndexHTML[index.html] --API交互--> FetchAPI
      IndexHTML --推送--> SW[sw.js]
    end

    subgraph 构建
      Vite[vite.config.js] --依赖--> VitePkg[vite]
      Vite --插件--> CustomPlugin[customServerPlugin()]
    end


    subgraph 依赖
      WebPush[@block65/webcrypto-web-push]
      FetchAPI --推送加密--> WebPush
    end

    IndexHTML --构建--> Vite


```