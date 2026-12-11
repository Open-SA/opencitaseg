<?php

/**
 * -------------------------------------------------------------------------
 * opencitaseg plugin for GLPI
 * -------------------------------------------------------------------------
 *
 * LICENSE
 *
 * This file is part of opencitaseg.
 *
 * opencitaseg is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * any later version.
 *
 * opencitaseg is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with opencitaseg. If not, see <http://www.gnu.org/licenses/>.
 * -------------------------------------------------------------------------
 * @copyright Copyright (C) 2013-2026 by opencitaseg plugin team.
 * @license   GPLv2 https://www.gnu.org/licenses/gpl-2.0.html
 * @link      https://github.com/Open-SA/opencitaseg
 * -------------------------------------------------------------------------
 */

use GlpiPlugin\Opencitaseg\Cite;
use GlpiPlugin\Opencitaseg\CiteNotification;

function plugin_opencitaseg_install()
{
    global $DB;

    $table = 'glpi_plugin_opencitaseg_cites';

    if (! $DB->tableExists($table)) {
        $query = "CREATE TABLE `$table` (
            `id` bigint unsigned NOT NULL AUTO_INCREMENT,
            `itilfollowups_id_source` bigint unsigned NOT NULL COMMENT 'ID de la respuesta nueva',
            `itemtype_target` varchar(100) NOT NULL DEFAULT 'ITILFollowup' COMMENT 'Clase del objeto citado',
            `items_id_target` bigint unsigned NOT NULL COMMENT 'ID del objeto citado',
            PRIMARY KEY (`id`),
            KEY `source` (`itilfollowups_id_source`),
            KEY `target` (`itemtype_target`, `items_id_target`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;";

        $DB->doQueryOrDie($query, $DB->error());
    } else {
        if (! $DB->fieldExists($table, 'itemtype_target')) {
            $DB->doQueryOrDie(
                "ALTER TABLE `$table`
                    ADD COLUMN `itemtype_target` varchar(100) NOT NULL DEFAULT 'ITILFollowup'
                        COMMENT 'Clase del objeto citado'
                    AFTER `itilfollowups_id_source`",
                $DB->error(),
            );
        }

        if ($DB->fieldExists($table, 'itilfollowups_id_target')) {
            $DB->doQueryOrDie(
                "ALTER TABLE `$table`
                    CHANGE COLUMN `itilfollowups_id_target` `items_id_target`
                        bigint unsigned NOT NULL COMMENT 'ID del objeto citado'",
                $DB->error(),
            );
        }
    }

    $configTable = 'glpi_plugin_opencitaseg_configs';

    if (! $DB->tableExists($configTable)) {
        $query = "CREATE TABLE `$configTable` (
            `id` int unsigned NOT NULL AUTO_INCREMENT,
            `entities_id` int unsigned NOT NULL DEFAULT 0,
            `use_parent_config` tinyint NOT NULL DEFAULT 1 COMMENT 'Hereda de la entidad padre',
            `is_active` tinyint NOT NULL DEFAULT 1 COMMENT 'Citas habilitadas en la entidad',
            `default_private` tinyint NOT NULL DEFAULT 0 COMMENT 'Valor inicial de is_private en la cita',
            `is_active_tasks` tinyint NOT NULL DEFAULT 1 COMMENT 'Citas habilitadas sobre tareas',
            PRIMARY KEY (`id`),
            UNIQUE KEY `entities_id` (`entities_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;";

        $DB->doQueryOrDie($query, $DB->error());
    }

    if (! $DB->fieldExists($configTable, 'is_active_tasks')) {
        $DB->doQueryOrDie(
            "ALTER TABLE `$configTable`
                ADD COLUMN `is_active_tasks` tinyint NOT NULL DEFAULT 1
                    COMMENT 'Citas habilitadas sobre tareas'
                AFTER `is_active`",
            $DB->error(),
        );
    }

    $DB->doQueryOrDie(
        "INSERT IGNORE INTO `$configTable`
            (`entities_id`, `use_parent_config`, `is_active`, `default_private`)
         VALUES (0, 0, 1, 0)",
        $DB->error(),
    );

    if (! CiteNotification::install()) {
        return false;
    }

    return true;
}

function plugin_opencitaseg_uninstall()
{
    global $DB;

    foreach (['glpi_plugin_opencitaseg_cites', 'glpi_plugin_opencitaseg_configs'] as $table) {
        if ($DB->tableExists($table)) {
            $DB->doQueryOrDie("DROP TABLE `$table`", $DB->error());
        }
    }

    CiteNotification::uninstall();

    return true;
}


function plugin_opencitaseg_item_add(object $item)
{
    if (! $item instanceof ITILFollowup) {
        return;
    }

    if (! isset($_POST['_quoted_followup_id']) || empty($_POST['_quoted_followup_id'])) {
        return;
    }

    $targetId   = (int) $_POST['_quoted_followup_id'];
    $targetType = (string) ($_POST['_quoted_itemtype'] ?? 'ITILFollowup');

    $target = plugin_opencitaseg_validate_quote($item, $targetType, $targetId);
    if ($target === null) {
        return;
    }

    $cite = new Cite();
    $cite->add([
        'itilfollowups_id_source' => $item->fields['id'],
        'itemtype_target'         => $targetType,
        'items_id_target'         => $targetId,
    ]);

    // Se notifica al autor de lo citado, sea seguimiento o tarea.
    if ($target['item'] instanceof ITILFollowup || $target['item'] instanceof CommonITILTask) {
        CiteNotification::raiseForCite($item, $target['item']);
    }
}

/**
 * Valida que el seguimiento $item pueda citar el item indicado: que exista y
 * sea citable, que pertenezca al mismo objeto ITIL, que el usuario lo pueda
 * ver y que la configuracion de la entidad lo admita.
 *
 * Usa $item->fields para el objeto ITIL padre, asi que sirve tanto despues
 * del alta (item_add) como de la edicion (item_update).
 *
 * @return array{item: CommonDBTM, parent_itemtype: string, parent_id: int, is_private: bool}|null
 */
function plugin_opencitaseg_validate_quote(ITILFollowup $item, string $targetType, int $targetId): ?array
{
    // Un seguimiento no se cita a si mismo. En la edicion GLPI esconde los
    // botones del item que se esta editando, pero el POST se puede armar a mano.
    if ($targetType === 'ITILFollowup' && $targetId === (int) $item->fields['id']) {
        return null;
    }

    $target = Cite::loadQuotable($targetType, $targetId);
    if ($target === null) {
        return null;
    }

    if (
        $target['parent_itemtype'] !== $item->fields['itemtype']
        || $target['parent_id'] !== (int) $item->fields['items_id']
    ) {
        return null;
    }

    if (! $target['item']->canViewItem()) {
        return null;
    }

    if (
        ! \GlpiPlugin\Opencitaseg\Config::isActiveForItem(
            (string) $item->fields['itemtype'],
            (int) $item->fields['items_id'],
        )
    ) {
        return null;
    }

    if (
        ! \GlpiPlugin\Opencitaseg\Config::acceptsQuote(
            (string) $item->fields['itemtype'],
            (int) $item->fields['items_id'],
            $targetType,
        )
    ) {
        return null;
    }

    return $target;
}

/**
 * Fuerza la privacidad de la cita cuando el seguimiento citado es privado.
 *
 * Corre en pre_item_add porque necesita pisar el input antes de que GLPI
 * escriba la fila. El checkbox que marca el JS es solo UX: este es el control
 * real, y es el que impide que alguien publique contenido privado mandando
 * el POST a mano.
 */
function plugin_opencitaseg_pre_item_add(object $item)
{
    if (empty($item->input['_quoted_followup_id'])) {
        return $item;
    }

    // #48: una respuesta que es solo la cita se rechaza. El aviso del JS es
    // UX; este es el control real, que cubre tambien el POST armado a mano.
    if (! Cite::hasOwnContent((string) ($item->input['content'] ?? ''))) {
        Session::addMessageAfterRedirect(
            __s('Write your reply below the quote', 'opencitaseg'),
            false,
            ERROR,
        );
        $item->input = false;

        return $item;
    }

    $target = Cite::loadQuotable(
        (string) ($item->input['_quoted_itemtype'] ?? 'ITILFollowup'),
        (int) $item->input['_quoted_followup_id'],
    );

    if ($target === null) {
        return $item;
    }

    if (
        $target['parent_itemtype'] !== ($item->input['itemtype'] ?? null)
        || $target['parent_id'] !== (int) ($item->input['items_id'] ?? 0)
    ) {
        return $item;
    }

    if ($target['is_private']) {
        $item->input['is_private'] = 1;
    }

    return $item;
}

/**
 * Citar desde la edicion de un seguimiento ya creado (#52).
 *
 * Mismos controles que en el alta: una edicion que deja solo la cita se
 * rechaza (#48) y, si lo citado es privado, el seguimiento queda privado.
 *
 * Ademas, aunque la edicion no traiga una cita nueva, si el seguimiento ya
 * citaba un item privado no se lo deja pasar a publico: sin esto, citar algo
 * privado y despues destildar "Privado" al editar publicaba la cita.
 *
 * El objeto ITIL padre se toma de $item->fields (lo que esta en la base) y no
 * del input, que en la edicion viene del formulario.
 */
function plugin_opencitaseg_pre_item_update(object $item)
{
    if (! $item instanceof ITILFollowup || ! is_array($item->input)) {
        return $item;
    }

    if (! empty($item->input['_quoted_followup_id'])) {
        $content = (string) ($item->input['content'] ?? $item->fields['content'] ?? '');
        if (! Cite::hasOwnContent($content)) {
            Session::addMessageAfterRedirect(
                __s('Write your reply below the quote', 'opencitaseg'),
                false,
                ERROR,
            );
            $item->input = false;

            return $item;
        }

        $targetType = (string) ($item->input['_quoted_itemtype'] ?? 'ITILFollowup');
        $targetId   = (int) $item->input['_quoted_followup_id'];

        $target = $targetType === 'ITILFollowup' && $targetId === (int) $item->fields['id']
            ? null
            : Cite::loadQuotable($targetType, $targetId);

        if (
            $target !== null
            && $target['parent_itemtype'] === $item->fields['itemtype']
            && $target['parent_id'] === (int) $item->fields['items_id']
            && $target['is_private']
        ) {
            $item->input['is_private'] = 1;

            return $item;
        }
    }

    // Cita ya guardada en este seguimiento: si apunta a algo privado y el
    // contenido la sigue teniendo, el seguimiento no puede pasar a publico. Se
    // mira el contenido porque al citar otra cosa el JS saca la cita anterior
    // del editor, y en ese caso la fila vieja se reemplaza en item_update.
    if (isset($item->input['is_private']) && (int) $item->input['is_private'] === 0) {
        $content = (string) ($item->input['content'] ?? $item->fields['content'] ?? '');
        $cite    = new Cite();
        foreach ($cite->find(['itilfollowups_id_source' => (int) $item->fields['id']]) as $row) {
            $anchor = '/#' . preg_quote((string) $row['itemtype_target'], '/')
                . '_' . (int) $row['items_id_target'] . '(?!\\d)/';
            if (! preg_match($anchor, $content)) {
                continue;
            }

            $previous = Cite::loadQuotable((string) $row['itemtype_target'], (int) $row['items_id_target']);
            if ($previous !== null && $previous['is_private']) {
                $item->input['is_private'] = 1;
                break;
            }
        }
    }

    return $item;
}

/**
 * Registra la cita agregada al editar un seguimiento (#52).
 *
 * Un seguimiento tiene una sola cita (el JS reemplaza la anterior en el
 * editor), asi que la fila previa se reemplaza. Si se vuelve a citar el mismo
 * item no se toca nada ni se notifica de nuevo.
 */
function plugin_opencitaseg_item_update(object $item)
{
    if (! $item instanceof ITILFollowup || empty($item->input['_quoted_followup_id'])) {
        return;
    }

    $targetType = (string) ($item->input['_quoted_itemtype'] ?? 'ITILFollowup');
    $targetId   = (int) $item->input['_quoted_followup_id'];

    $target = plugin_opencitaseg_validate_quote($item, $targetType, $targetId);
    if ($target === null) {
        return;
    }

    $cite    = new Cite();
    $sameOne = false;
    foreach ($cite->find(['itilfollowups_id_source' => (int) $item->fields['id']]) as $row) {
        if ($row['itemtype_target'] === $targetType && (int) $row['items_id_target'] === $targetId) {
            $sameOne = true;
            continue;
        }

        $cite->delete(['id' => $row['id']], true);
    }

    if ($sameOne) {
        return;
    }

    $cite->add([
        'itilfollowups_id_source' => $item->fields['id'],
        'itemtype_target'         => $targetType,
        'items_id_target'         => $targetId,
    ]);

    if ($target['item'] instanceof ITILFollowup || $target['item'] instanceof CommonITILTask) {
        CiteNotification::raiseForCite($item, $target['item']);
    }
}
