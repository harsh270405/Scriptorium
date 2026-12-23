import editor.models
from django.db import migrations, models
from django.utils import timezone
from pycrdt import Doc, Text


def code_to_yjs(apps, schema_editor):
    """Rebuild Yjs state from code_content, which was the live copy until now."""
    Room = apps.get_model('editor', 'Room')
    Room.objects.update(yjs_state=None)
    for room in Room.objects.filter(expires_at__gt=timezone.now()).exclude(code_content=''):
        doc = Doc()
        code = doc.get('code', type=Text)
        code += room.code_content.replace('\r\n', '\n')
        room.yjs_state = doc.get_update()
        room.save(update_fields=['yjs_state'])


class Migration(migrations.Migration):
    # PostgreSQL cannot alter a table that has pending row changes in the same
    # transaction, so the data and schema steps commit separately.
    atomic = False

    dependencies = [('editor', '0003_room_revision')]

    operations = [
        migrations.RunPython(code_to_yjs, migrations.RunPython.noop),
        migrations.RemoveField(model_name='room', name='code_content'),
        migrations.RemoveField(model_name='room', name='revision'),
        migrations.AlterField(
            model_name='room', name='room_id',
            field=models.CharField(max_length=128, primary_key=True, serialize=False, unique=True),
        ),
        migrations.AlterField(
            model_name='room', name='language',
            field=models.CharField(default='java', max_length=32),
        ),
        migrations.AlterField(
            model_name='room', name='expires_at',
            field=models.DateTimeField(db_index=True, default=editor.models.default_expiration),
        ),
    ]
