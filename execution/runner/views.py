import json

from celery.result import AsyncResult
from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse

from .languages import LANGUAGES
from .tasks import execute_code, not_run

MAX_CODE_LENGTH = 200_000
MAX_INPUT_LENGTH = 2_000_000  # For all inputs together.
MAX_INPUTS = 10


def refuse(status, detail):
    return JsonResponse({'detail': detail}, status=status)


def submit_job(request):
    if request.method != 'POST':
        return refuse(405, 'Use POST to submit code.')
    # Browsers don't let other websites send this type, so they can't start runs.
    if request.content_type != 'application/json':
        return refuse(415, 'Send the code as JSON.')

    try:
        data = json.loads(request.body)
    except RequestDataTooBig:
        return refuse(413, 'Code or input is too large.')
    except (ValueError, RecursionError):
        return refuse(400, 'Request body must be valid JSON.')
    if not isinstance(data, dict):
        return refuse(400, 'Request body must be a JSON object.')

    language, code, inputs = data.get('language'), data.get('code'), data.get('inputs')
    if not isinstance(language, str) or language not in LANGUAGES:
        return refuse(400, 'Unsupported language.')
    if not isinstance(code, str) or not isinstance(inputs, list) or not all(
            isinstance(text, str) for text in inputs):
        return refuse(400, 'Code must be text, and inputs a list of text.')
    if not 1 <= len(inputs) <= MAX_INPUTS:
        return refuse(400, f'Send between 1 and {MAX_INPUTS} inputs.')
    if not code.strip():
        return refuse(400, 'Write some code before running it.')
    if len(code) > MAX_CODE_LENGTH or sum(map(len, inputs)) > MAX_INPUT_LENGTH:
        return refuse(413, 'Code or input is too large.')

    task = execute_code.delay(language, code, inputs)
    return JsonResponse({'task_id': task.id}, status=202)


def get_status(request, task_id):
    task = AsyncResult(task_id)
    if task.successful():
        result = task.result
    elif task.failed():
        result = not_run('Could not run', 'The execution worker could not complete this run.')
    elif task.state == 'REVOKED':
        result = not_run('Not run', 'Too many programs are waiting to run. Try again in a moment.')
    else:
        return JsonResponse({'status': 'processing'})
    return JsonResponse({'status': 'done', 'result': result})
