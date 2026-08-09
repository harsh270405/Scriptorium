# Generated manually for the persisted canonical Yjs document state.
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('editor', '0001_initial')]

    operations = [
        migrations.AddField(
            model_name='room',
            name='yjs_state',
            field=models.BinaryField(blank=True, null=True),
        ),
    ]
