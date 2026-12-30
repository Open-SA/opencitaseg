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
            `itemtype_source` varchar(100) NOT NULL DEFAULT 'ITILFollowup' COMMENT 'Clase de lo que cita',
            `items_id_source` bigint unsigned NOT NULL COMMENT 'ID de lo que cita',
            `itemtype_target` varchar(100) NOT NULL DEFAULT 'ITILFollowup' COMMENT 'Clase del objeto citado',
            `items_id_target` bigint unsigned NOT NULL COMMENT 'ID del objeto citado',
            PRIMARY KEY (`id`),
            KEY `source` (`itemtype_source`, `items_id_source`),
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

    // #54: tambien citan las tareas, asi que el origen pasa a ser itemtype +
    // id, igual que el destino. Las filas existentes son todas de
    // seguimientos, que es el valor por defecto de la columna nueva.
    if ($DB->fieldExists($table, 'itilfollowups_id_source')) {
        $DB->doQueryOrDie(
            "ALTER TABLE `$table`
                CHANGE COLUMN `itilfollowups_id_source` `items_id_source`
                    bigint unsigned NOT NULL COMMENT 'ID de lo que cita'",
            $DB->error(),
        );
    }

    if (! $DB->fieldExists($table, 'itemtype_source')) {
        $DB->doQueryOrDie(
            "ALTER TABLE `$table`
                ADD COLUMN `itemtype_source` varchar(100) NOT NULL DEFAULT 'ITILFollowup'
                    COMMENT 'Clase de lo que cita'
                AFTER `id`,
                DROP INDEX `source`,
                ADD INDEX `source` (`itemtype_source`, `items_id_source`)",
            $DB->error(),
        );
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
            `is_active_selection` tinyint NOT NULL DEFAULT 1 COMMENT 'Citas de texto seleccionado',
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

    if (! $DB->fieldExists($configTable, 'is_active_selection')) {
        $DB->doQueryOrDie(
            "ALTER TABLE `$configTable`
                ADD COLUMN `is_active_selection` tinyint NOT NULL DEFAULT 1
                    COMMENT 'Citas de texto seleccionado'
                AFTER `is_active_tasks`",
            $DB->error(),
        );
    }

    // Configuracion de la entidad raiz, solo si no existe. Antes era un
    // INSERT IGNORE: en cada actualizacion la fila ya estaba y MySQL dejaba un
    // warning 1062 (Duplicate entry) que GLPI registra en php-errors.log.
    $raiz = $DB->request([
        'FROM'  => $configTable,
        'WHERE' => ['entities_id' => 0],
        'LIMIT' => 1,
    ]);
    if (count($raiz) === 0) {
        $DB->insert($configTable, [
            'entities_id'       => 0,
            'use_parent_config' => 0,
            'is_active'         => 1,
            'default_private'   => 0,
        ]);
    }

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


/**
 * Tipos que pueden citar: los seguimientos y, desde #54, las tareas.
 */
function plugin_opencitaseg_is_quoting_type(object $item): bool
{
    return $item instanceof ITILFollowup || $item instanceof CommonITILTask;
}

/**
 * Registra la cita del seguimiento o la tarea recien creados y notifica al
 * autor de lo citado.
 */
function plugin_opencitaseg_item_add(object $item)
{
    if (! plugin_opencitaseg_is_quoting_type($item) || empty($item->input['_quoted_followup_id'])) {
        return;
    }

    $targetId   = (int) $item->input['_quoted_followup_id'];
    $targetType = (string) ($item->input['_quoted_itemtype'] ?? 'ITILFollowup');

    $target = plugin_opencitaseg_validate_quote($item, $targetType, $targetId);
    if ($target === null) {
        return;
    }

    $cite = new Cite();
    $cite->add([
        'itemtype_source' => $item::class,
        'items_id_source' => $item->fields['id'],
        'itemtype_target' => $targetType,
        'items_id_target' => $targetId,
    ]);

    if ($target['item'] instanceof ITILFollowup || $target['item'] instanceof CommonITILTask) {
        CiteNotification::raiseForCite($item, $target['item']);
    }
}

/**
 * Valida que $item (seguimiento o tarea ya guardados) pueda citar el item
 * indicado: que exista y sea citable, que pertenezca al mismo objeto ITIL,
 * que el usuario lo pueda ver y que la configuracion de la entidad lo admita.
 *
 * El objeto ITIL padre se toma de $item->fields, asi que sirve tanto despues
 * del alta (item_add) como de la edicion (item_update).
 *
 * @return array{item: CommonDBTM, parent_itemtype: string, parent_id: int, is_private: bool}|null
 */
function plugin_opencitaseg_validate_quote(CommonDBTM $item, string $targetType, int $targetId): ?array
{
    // Un item no se cita a si mismo. En la edicion GLPI esconde los botones
    // del item que se esta editando, pero el POST se puede armar a mano.
    if ($targetType === $item::class && $targetId === (int) $item->fields['id']) {
        return null;
    }

    $parent = Cite::parentOf($item, $item->fields);
    if ($parent === null) {
        return null;
    }

    [$parentType, $parentId] = $parent;

    $target = Cite::loadQuotable($targetType, $targetId);
    if ($target === null) {
        return null;
    }

    if ($target['parent_itemtype'] !== $parentType || $target['parent_id'] !== $parentId) {
        return null;
    }

    if (! $target['item']->canViewItem()) {
        return null;
    }

    if (! \GlpiPlugin\Opencitaseg\Config::isActiveForItem($parentType, $parentId)) {
        return null;
    }

    if (! \GlpiPlugin\Opencitaseg\Config::acceptsQuote($parentType, $parentId, $targetType)) {
        return null;
    }

    return $target;
}

/**
 * Controles del input comunes al alta y a la edicion.
 *
 * - Una respuesta que es solo la cita se rechaza (#48). El aviso del JS es
 *   UX; este es el control real, que cubre tambien el POST armado a mano.
 * - Si lo citado es privado, lo que cita queda privado. El checkbox que marca
 *   el JS es solo UX: este es el control que impide publicar contenido
 *   privado mandando el POST a mano.
 *
 * $parent es el objeto ITIL padre de lo que cita: en el alta sale del input y
 * en la edicion de lo que esta en la base.
 *
 * Devuelve false si el input se rechazo.
 *
 * @param array{0: string, 1: int}|null $parent
 */
function plugin_opencitaseg_check_quote_input(CommonDBTM $item, ?array $parent, int $ownId): bool
{
    $content = (string) ($item->input['content'] ?? $item->fields['content'] ?? '');
    if (! Cite::hasOwnContent($content)) {
        Session::addMessageAfterRedirect(
            __s('Write your reply below the quote', 'opencitaseg'),
            false,
            ERROR,
        );
        $item->input = false;

        return false;
    }

    $targetType = (string) ($item->input['_quoted_itemtype'] ?? 'ITILFollowup');
    $targetId   = (int) $item->input['_quoted_followup_id'];

    if ($parent === null || ($targetType === $item::class && $targetId === $ownId)) {
        return true;
    }

    $target = Cite::loadQuotable($targetType, $targetId);
    if (
        $target !== null
        && $target['parent_itemtype'] === $parent[0]
        && $target['parent_id'] === $parent[1]
        && $target['is_private']
    ) {
        $item->input['is_private'] = 1;
    }

    return true;
}

function plugin_opencitaseg_pre_item_add(object $item)
{
    if (
        ! plugin_opencitaseg_is_quoting_type($item)
        || ! is_array($item->input)
        || empty($item->input['_quoted_followup_id'])
    ) {
        return $item;
    }

    plugin_opencitaseg_check_quote_input($item, Cite::parentOf($item, $item->input), 0);

    return $item;
}

/**
 * Citar desde la edicion de un seguimiento (#52) o de una tarea (#54).
 *
 * Mismos controles que en el alta. Ademas, aunque la edicion no traiga una
 * cita nueva, si el item ya citaba algo privado y el contenido la conserva,
 * no se lo deja pasar a publico: sin esto, citar algo privado y despues
 * destildar "Privado" al editar publicaba la cita.
 *
 * El objeto ITIL padre se toma de $item->fields (lo que esta en la base) y no
 * del input, que en la edicion viene del formulario.
 */
function plugin_opencitaseg_pre_item_update(object $item)
{
    if (! plugin_opencitaseg_is_quoting_type($item) || ! is_array($item->input)) {
        return $item;
    }

    $ownId = (int) $item->fields['id'];

    if (! empty($item->input['_quoted_followup_id'])) {
        if (! plugin_opencitaseg_check_quote_input($item, Cite::parentOf($item, $item->fields), $ownId)) {
            return $item;
        }

        if ((int) ($item->input['is_private'] ?? 0) === 1) {
            return $item;
        }
    }

    // Cita ya guardada en este item: si apunta a algo privado y el contenido
    // la sigue teniendo, no puede pasar a publico. Se mira el contenido porque
    // al citar otra cosa el JS saca la cita anterior del editor, y en ese caso
    // la fila vieja se reemplaza en item_update.
    if (isset($item->input['is_private']) && (int) $item->input['is_private'] === 0) {
        $content = (string) ($item->input['content'] ?? $item->fields['content'] ?? '');
        $cite    = new Cite();
        $rows    = $cite->find([
            'itemtype_source' => $item::class,
            'items_id_source' => $ownId,
        ]);

        foreach ($rows as $row) {
            $anchor = '/#' . preg_quote((string) $row['itemtype_target'], '/')
                . '_' . (int) $row['items_id_target'] . '(?!\d)/';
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
 * Registra la cita agregada al editar un seguimiento o una tarea.
 *
 * Cada item tiene una sola cita (el JS reemplaza la anterior en el editor),
 * asi que la fila previa se reemplaza. Si se vuelve a citar el mismo item no
 * se toca nada ni se notifica de nuevo.
 */
function plugin_opencitaseg_item_update(object $item)
{
    if (! plugin_opencitaseg_is_quoting_type($item) || empty($item->input['_quoted_followup_id'])) {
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
    $rows    = $cite->find([
        'itemtype_source' => $item::class,
        'items_id_source' => (int) $item->fields['id'],
    ]);

    foreach ($rows as $row) {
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
        'itemtype_source' => $item::class,
        'items_id_source' => $item->fields['id'],
        'itemtype_target' => $targetType,
        'items_id_target' => $targetId,
    ]);

    if ($target['item'] instanceof ITILFollowup || $target['item'] instanceof CommonITILTask) {
        CiteNotification::raiseForCite($item, $target['item']);
    }
}
