<?php

use GlpiPlugin\Opencitaseg\Config;

Session::checkLoginUser();

header('Content-Type: application/json');

$itemtype = (string) ($_GET['itemtype'] ?? '');
$items_id = (int) ($_GET['items_id'] ?? 0);

if ($items_id <= 0 || ! in_array($itemtype, ['Ticket', 'Change', 'Problem'], true)) {
    http_response_code(400);
    echo json_encode(['active' => false]);
    exit;
}

$resolved = Config::resolveForItem($itemtype, $items_id);

// Textos que dibuja citas.js, traducidos con el traductor de GLPI para que
// apliquen los overrides de files/_locales (por ejemplo, los de OpenI18N). El
// diccionario estatico de public/js/locales no pasa por el traductor y queda
// como respaldo en el navegador (#55).
//
// Solo se mandan los que tienen traduccion: si __() devuelve el msgid, el JS
// usa el diccionario estatico en lugar de pisarlo con el texto en ingles.
$labels = [];
foreach (
    [
        'Quote',
        'Quote this followup',
        'Quote this task',
        'Quoting %s',
        'Quoting an automatic task',
        'User',
        'Write your reply below the quote',
        'The quoted item is private, so this reply will be private too',
        // Cita de texto seleccionado (#56).
        'Quoting %s (excerpt)',
        'Quote selection',
    ] as $msgid
) {
    $translated = __($msgid, 'opencitaseg');
    if ($translated !== $msgid) {
        $labels[$msgid] = $translated;
    }
}

echo json_encode([
    'active'          => $resolved !== null && $resolved['accepts_quotes'] && $resolved['is_active'],
    'active_tasks'    => $resolved !== null && $resolved['accepts_quotes'] && $resolved['is_active_tasks'],
    'default_private' => $resolved !== null && $resolved['default_private'],
    // Solo apaga el boton flotante sobre el texto seleccionado (#56): que tipo
    // se puede citar sigue dependiendo de active y active_tasks.
    'active_selection' => $resolved !== null && $resolved['accepts_quotes'] && $resolved['is_active_selection'],
    'labels'           => (object) $labels,
]);
