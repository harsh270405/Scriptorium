import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from celery.result import AsyncResult
from .languages import LANGUAGES
from .tasks import execute_code

# Older clients may still send "node" for JavaScript.
SUPPORTED_LANGUAGES = {*LANGUAGES, "node"}

@csrf_exempt
def submit_job(request):
    if request.method != "POST":
        return JsonResponse({"detail": "Use POST to submit code."}, status=405)

    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({"detail": "Request body must be valid JSON."}, status=400)

    language = data.get("language", "java")
    code = data.get("code", "")
    stdin_data = data.get("stdin", "")
    if language not in SUPPORTED_LANGUAGES:
        return JsonResponse({"detail": "Unsupported language."}, status=400)
    if not isinstance(code, str) or not isinstance(stdin_data, str):
        return JsonResponse({"detail": "Code and input must be strings."}, status=400)
    if not code.strip():
        return JsonResponse({"detail": "Write some code before running it."}, status=400)
    if len(code) > 200_000 or len(stdin_data) > 100_000:
        return JsonResponse({"detail": "Code or input is too large."}, status=413)

    task = execute_code.delay(language, code, stdin_data)
    return JsonResponse({"task_id": task.id}, status=202)

def get_status(request, task_id):
    # Check Redis for the Celery task result
    task_result = AsyncResult(task_id)
    
    if task_result.successful():
        return JsonResponse({
            "status": "completed",
            "result": task_result.result
        })
    if task_result.failed():
        return JsonResponse({
            "status": "error",
            "result": {"status": "error", "output": "The execution worker could not complete this job."},
        })
    return JsonResponse({"status": "processing"})
