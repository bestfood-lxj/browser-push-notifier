curl https://reminder-push-worker.bestfood-lxj.workers.dev/api/reminders -v -H "Authorization: Bearer $WORKER_AUTH_TOKEN"


curl https://reminder-push-worker.bestfood-lxj.workers.dev/api/reminders/next-alarm -v -H "Authorization: Bearer $WORKER_AUTH_TOKEN"