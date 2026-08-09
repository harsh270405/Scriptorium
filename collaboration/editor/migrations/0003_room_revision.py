from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('editor', '0002_room_yjs_state')]

    operations = [migrations.AddField(model_name='room', name='revision', field=models.PositiveIntegerField(default=0))]
