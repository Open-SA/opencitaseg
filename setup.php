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

use GlpiPlugin\Opencitaseg\CiteNotification;

define('PLUGIN_OPENCITASEG_VERSION', '11.2.10');

define("PLUGIN_OPENCITASEG_MIN_GLPI_VERSION", "11.0.0");

define("PLUGIN_OPENCITASEG_MAX_GLPI_VERSION", "11.0.99");

/**
 * Init hooks of the plugin.
 * REQUIRED
 */
function plugin_init_opencitaseg(): void
{
    global $PLUGIN_HOOKS;

    $PLUGIN_HOOKS['csrf_compliant']['opencitaseg'] = true;

    // Citan los seguimientos y, desde #54, las tareas: al crearlos y al
    // editarlos (#52).
    foreach (['ITILFollowup', 'TicketTask', 'ChangeTask', 'ProblemTask'] as $itemtype) {
        $PLUGIN_HOOKS['pre_item_add']['opencitaseg'][$itemtype]    = 'plugin_opencitaseg_pre_item_add';
        $PLUGIN_HOOKS['item_add']['opencitaseg'][$itemtype]        = 'plugin_opencitaseg_item_add';
        $PLUGIN_HOOKS['pre_item_update']['opencitaseg'][$itemtype] = 'plugin_opencitaseg_pre_item_update';
        $PLUGIN_HOOKS['item_update']['opencitaseg'][$itemtype]     = 'plugin_opencitaseg_item_update';
    }

    Plugin::registerClass(\GlpiPlugin\Opencitaseg\Config::class, [
        'addtabon' => ['Entity'],
    ]);

    foreach (CiteNotification::getTargetClasses() as $targetClass) {
        $PLUGIN_HOOKS['item_get_events']['opencitaseg'][$targetClass]
        = [CiteNotification::class, 'addEvents'];
        $PLUGIN_HOOKS['item_add_targets']['opencitaseg'][$targetClass]
        = [CiteNotification::class, 'addTargets'];
        $PLUGIN_HOOKS['item_action_targets']['opencitaseg'][$targetClass]
        = [CiteNotification::class, 'actionTargets'];
        $PLUGIN_HOOKS['item_get_datas']['opencitaseg'][$targetClass]
        = [CiteNotification::class, 'addData'];
    }

    $lang    = $_SESSION['glpilanguage'] ?? 'en_GB';
    $basedir = Plugin::getPhpDir('opencitaseg') . '/public/js/locales/';
    if (! preg_match('/^[a-z]{2}_[A-Z]{2}$/', $lang) || ! file_exists($basedir . $lang . '.js')) {
        $lang = 'en_GB';
    }

    $PLUGIN_HOOKS['add_javascript']['opencitaseg'] = [
        'js/locales/' . $lang . '.js',
        'js/citas.js',
    ];
    $PLUGIN_HOOKS['add_css']['opencitaseg'] = ['css/citas.css'];
}

/**
 * Get the name and the version of the plugin
 * REQUIRED
 *
 * @return array{
 *      name: string,
 *      version: string,
 *      author: string,
 *      license: string,
 *      homepage: string,
 *      requirements: array{
 *          glpi: array{
 *              min: string,
 *              max: string,
 *          }
 *      }
 * }
 */
function plugin_version_opencitaseg(): array
{
    return [
        'name'         => 'opencitaseg',
        'version'      => PLUGIN_OPENCITASEG_VERSION,
        'author'       => '<a href="http://www.opensa.com.ar">OPENSA\'</a>',
        'license'      => 'GPLv2+',
        'homepage'     => 'https://github.com/Open-SA/opencitaseg',
        'requirements' => [
            'glpi' => [
                'min' => PLUGIN_OPENCITASEG_MIN_GLPI_VERSION,
                'max' => PLUGIN_OPENCITASEG_MAX_GLPI_VERSION,
            ],
        ],
    ];
}

/**
 * Check pre-requisites before install
 * OPTIONAL
 */
function plugin_opencitaseg_check_prerequisites(): bool
{
    return true;
}

/**
 * Check configuration process
 * OPTIONAL
 *
 * @param bool $verbose Whether to display message on failure. Defaults to false.
 */
function plugin_opencitaseg_check_config(bool $verbose = false): bool
{
    // Your configuration check
    return true;

    // Example:
    // if ($verbose) {
    //    echo __('Installed / not configured', 'opencitaseg');
    // }
    // return false;
}
