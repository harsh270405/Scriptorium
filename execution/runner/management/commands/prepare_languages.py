from django.core.management.base import BaseCommand
from runner.languages import LANGUAGES, prepare_image
from runner.tasks import docker_client


class Command(BaseCommand):
    help = "Download and build every language sandbox, so that first runs are fast"

    def handle(self, *args, **options):
        for language in LANGUAGES:
            self.stdout.write(f"{language}... ", ending='')
            self.stdout.flush()
            prepare_image(docker_client(), language)
            self.stdout.write(self.style.SUCCESS("ready"))
